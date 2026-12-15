from fastapi import APIRouter, Depends, HTTPException, status, Request
from sqlalchemy.orm import Session
from datetime import datetime, timedelta, timezone
import random
from app.database import get_db
from app.models import User, PasswordReset
from app.schemas import PasswordResetRequest, PasswordResetVerify, PasswordResetComplete
from app.security import hash_password
from app.email_service import send_password_reset_email
from app.audit_logger import write_audit_log

router = APIRouter(prefix="/admin/password-reset", tags=["Password Reset"])


def _audit_password_reset(request: Request, user_id, action: str, summary: str, email: str, details=None):
    safe_details = {"email": email}
    if details:
        safe_details.update(details)
    write_audit_log(
        user_id=user_id,
        action=action,
        entity_type="auth",
        entity_id=user_id,
        details=safe_details,
        summary=summary,
        ip_address=request.client.host if request.client else None,
        user_agent=request.headers.get("user-agent"),
    )


def generate_code() -> str:
    """Generate 6-digit random code"""
    return ''.join([str(random.randint(0, 9)) for _ in range(6)])


@router.post("/request")
def request_password_reset(data: PasswordResetRequest, request: Request, db: Session = Depends(get_db)):
    """
    Request password reset code.
    - Find user by email
    - Generate and save 6-digit code
    - Send email with code
    """
    # Find user by email
    user = db.query(User).filter(User.email == data.email).first()
    
    if not user:
        _audit_password_reset(
            request, None, "PASSWORD_RESET_REQUEST", "Запрос восстановления пароля для несуществующего email",
            data.email, {"result": "user_not_found"}
        )
        # Don't reveal if user exists or not for security
        return {"message": "Если пользователь существует, код будет отправлен на его email"}
    
    # Generate code
    code = generate_code()
    expires_at = datetime.now(timezone.utc) + timedelta(minutes=10)
    
    # Save to database
    reset_record = PasswordReset(
        email=user.email,
        phone=user.phone,
        code=code,
        expires_at=expires_at
    )
    db.add(reset_record)
    db.commit()
    
    # Send email
    email_sent = send_password_reset_email(user.email, user.full_name or user.email, code)
    
    if not email_sent:
        _audit_password_reset(
            request, user.user_id, "PASSWORD_RESET_FAILED", f"Не удалось отправить код восстановления на {user.email}",
            user.email, {"reason": "email_send_failed"}
        )
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Не удалось отправить email. Попробуйте позже."
        )

    _audit_password_reset(
        request, user.user_id, "PASSWORD_RESET_REQUEST", f"Запрошен код восстановления пароля для {user.email}",
        user.email, {"result": "code_sent"}
    )
    return {"message": f"Код отправлен на email {user.email}"}


@router.post("/verify")
def verify_reset_code(data: PasswordResetVerify, request: Request, db: Session = Depends(get_db)):
    """
    Verify password reset code.
    - Check code exists and not expired
    - Check code not used
    - Verify code matches
    """
    # Find the most recent unused code for this email
    reset = db.query(PasswordReset).filter(
        PasswordReset.email == data.email,
        PasswordReset.code == data.code,
        PasswordReset.is_used == False
    ).order_by(PasswordReset.created_at.desc()).first()
    
    if not reset:
        _audit_password_reset(
            request, None, "PASSWORD_RESET_FAILED", f"Неверный код восстановления для {data.email}",
            data.email, {"reason": "invalid_code", "stage": "verify"}
        )
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Неверный код"
        )
    
    # Check if expired
    if reset.expires_at < datetime.now(timezone.utc):
        _audit_password_reset(
            request, None, "PASSWORD_RESET_FAILED", f"Истёкший код восстановления для {data.email}",
            data.email, {"reason": "expired_code", "stage": "verify"}
        )
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Код истёк. Запросите новый код."
        )

    user = db.query(User).filter(User.email == data.email).first()
    _audit_password_reset(
        request, user.user_id if user else None, "PASSWORD_RESET_VERIFY", f"Код восстановления подтверждён для {data.email}",
        data.email, {"stage": "verify"}
    )
    return {"message": "Код подтверждён", "valid": True}


@router.post("/complete")
def complete_password_reset(data: PasswordResetComplete, request: Request, db: Session = Depends(get_db)):
    """
    Complete password reset.
    - Verify code is valid
    - Hash new password (min 8 chars)
    - Update user password
    - Mark code as used
    """
    # Validate password length
    if len(data.new_password) < 8:
        _audit_password_reset(
            request, None, "PASSWORD_RESET_FAILED", f"Отклонена смена пароля для {data.email}: пароль короче 8 символов",
            data.email, {"reason": "password_too_short", "stage": "complete"}
        )
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Пароль должен быть минимум 8 символов"
        )
    
    # Find the most recent unused code for this email
    reset = db.query(PasswordReset).filter(
        PasswordReset.email == data.email,
        PasswordReset.code == data.code,
        PasswordReset.is_used == False
    ).order_by(PasswordReset.created_at.desc()).first()
    
    if not reset:
        _audit_password_reset(
            request, None, "PASSWORD_RESET_FAILED", f"Неверный код при смене пароля для {data.email}",
            data.email, {"reason": "invalid_code", "stage": "complete"}
        )
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Неверный код"
        )
    
    # Check if expired
    if reset.expires_at < datetime.now(timezone.utc):
        _audit_password_reset(
            request, None, "PASSWORD_RESET_FAILED", f"Истёкший код при смене пароля для {data.email}",
            data.email, {"reason": "expired_code", "stage": "complete"}
        )
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Код истёк. Запросите новый код."
        )
    
    # Find user
    user = db.query(User).filter(User.email == data.email).first()
    if not user:
        _audit_password_reset(
            request, None, "PASSWORD_RESET_FAILED", f"Смена пароля отклонена: пользователь {data.email} не найден",
            data.email, {"reason": "user_not_found", "stage": "complete"}
        )
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Пользователь не найден"
        )
    
    # Update password
    user.password_hash = hash_password(data.new_password)
    
    # Mark code as used
    reset.is_used = True
    
    db.commit()

    _audit_password_reset(
        request, user.user_id, "PASSWORD_RESET_COMPLETE", f"Пароль успешно изменён для {user.email}",
        user.email, {"stage": "complete"}
    )
    return {"message": "Пароль успешно изменён"}
