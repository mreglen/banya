from fastapi import APIRouter, Depends, HTTPException, status, Form, Request
from fastapi.security import OAuth2PasswordRequestForm  
from sqlalchemy.orm import Session
from datetime import datetime, timezone

from app import models, schemas, security, auth, database
from app.phone_utils import normalize_phone, is_phone_number
from app.audit_logger import write_audit_log

router = APIRouter(prefix="/admin", tags=["admin"])


def _audit_auth_event(request: Request, user_id, action: str, summary: str, details=None, entity_id=None):
    write_audit_log(
        user_id=user_id,
        action=action,
        entity_type="auth",
        entity_id=entity_id,
        details=details,
        summary=summary,
        ip_address=request.client.host if request.client else None,
        user_agent=request.headers.get("user-agent"),
    )

@router.post("/login", response_model=dict)
def login(
    request: Request,
    form_data: OAuth2PasswordRequestForm = Depends(),  
    db: Session = Depends(database.get_db)
):
    login_identifier = (form_data.username or "").strip()  # This is now email or phone
    password = form_data.password
    
    # Check if remember_me is in the request
    remember_me = False
    if hasattr(form_data, 'scopes') and form_data.scopes:
        # Try to get remember_me from form data
        try:
            import json
            # Some clients send it in scope or we can use a custom header
            remember_me = False  # Default
        except:
            pass
    
    # Determine if it's phone or email
    user = None
    if is_phone_number(login_identifier):
        normalized = normalize_phone(login_identifier)
        if normalized:
            user = db.query(models.User).filter(models.User.phone == normalized,
                models.User.deleted_at.is_(None),
            ).first()
    else:
        # Treat as email
        user = db.query(models.User).filter(models.User.email == login_identifier,
                models.User.deleted_at.is_(None),
            ).first()
    
    if not user:
        _audit_auth_event(
            request, None, "LOGIN_FAILED", f"Неудачный вход: пользователь {login_identifier} не найден",
            {"reason": "user_not_found", "login_identifier": login_identifier, "endpoint": "login"}
        )
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Неверный email/телефон или пароль"
        )

    if not user.is_active:
        _audit_auth_event(
            request, user.user_id, "LOGIN_FAILED", f"Неудачный вход: аккаунт {login_identifier} деактивирован",
            {"reason": "inactive_user", "login_identifier": login_identifier, "endpoint": "login"}, user.user_id
        )
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Аккаунт деактивирован"
        )

    if not security.verify_password(password, user.password_hash):
        _audit_auth_event(
            request, user.user_id, "LOGIN_FAILED", f"Неудачный вход: неверный пароль для {login_identifier}",
            {"reason": "invalid_password", "login_identifier": login_identifier, "endpoint": "login"}, user.user_id
        )
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Неверный email/телефон или пароль"
        )

    # Get client info
    ip_address = request.client.host if request.client else None
    user_agent = request.headers.get("user-agent", None)
    
    # Create session with tokens
    # Note: remember_me will be handled in a custom login endpoint
    tokens = auth.create_session_tokens(
        user_id=user.user_id,
        db=db,
        remember_me=False,  # Default, will be updated with custom endpoint
        ip_address=ip_address,
        user_agent=user_agent,
        device_info=None
    )

    _audit_auth_event(
        request, user.user_id, "LOGIN", f"Успешный вход: {user.full_name or login_identifier}",
        {"login_identifier": login_identifier, "remember_me": False, "endpoint": "login"}, user.user_id
    )
    return tokens

@router.get("/me", response_model=schemas.UserResponse)
def get_current_user_info(current_user: models.User = Depends(auth.get_current_user)):
    return current_user


@router.post("/login-with-remember", response_model=dict)
def login_with_remember(
    request: Request,
    form_data: OAuth2PasswordRequestForm = Depends(),
    db: Session = Depends(database.get_db)
):
    """Login with 'Remember Me' option for persistent sessions"""
    login_identifier = (form_data.username or "").strip()
    password = form_data.password
    
    # Determine if it's phone or email
    user = None
    if is_phone_number(login_identifier):
        normalized = normalize_phone(login_identifier)
        if normalized:
            user = db.query(models.User).filter(models.User.phone == normalized,
                models.User.deleted_at.is_(None),
            ).first()
    else:
        user = db.query(models.User).filter(models.User.email == login_identifier,
                models.User.deleted_at.is_(None),
            ).first()
    
    if not user:
        _audit_auth_event(
            request, None, "LOGIN_FAILED", f"Неудачный вход: пользователь {login_identifier} не найден",
            {"reason": "user_not_found", "login_identifier": login_identifier, "endpoint": "login-with-remember"}
        )
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Неверный email/телефон или пароль"
        )

    if not user.is_active:
        _audit_auth_event(
            request, user.user_id, "LOGIN_FAILED", f"Неудачный вход: аккаунт {login_identifier} деактивирован",
            {"reason": "inactive_user", "login_identifier": login_identifier, "endpoint": "login-with-remember"}, user.user_id
        )
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Аккаунт деактивирован"
        )

    if not security.verify_password(password, user.password_hash):
        _audit_auth_event(
            request, user.user_id, "LOGIN_FAILED", f"Неудачный вход: неверный пароль для {login_identifier}",
            {"reason": "invalid_password", "login_identifier": login_identifier, "endpoint": "login-with-remember"}, user.user_id
        )
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Неверный email/телефон или пароль"
        )

    # Get client info
    ip_address = request.client.host if request.client else None
    user_agent = request.headers.get("user-agent", None)
    
    # Create session with remember_me = True (30 days)
    tokens = auth.create_session_tokens(
        user_id=user.user_id,
        db=db,
        remember_me=True,
        ip_address=ip_address,
        user_agent=user_agent,
        device_info=None
    )

    _audit_auth_event(
        request, user.user_id, "LOGIN", f"Успешный вход с запоминанием: {user.full_name or login_identifier}",
        {"login_identifier": login_identifier, "remember_me": True, "endpoint": "login-with-remember"}, user.user_id
    )
    return tokens


@router.post("/refresh", response_model=dict)
def refresh_token(
    request: Request,
    db: Session = Depends(database.get_db)
):
    """Refresh access token using refresh token"""
    # Get refresh token from header
    auth_header = request.headers.get("Authorization")
    if not auth_header or not auth_header.startswith("Bearer "):
        _audit_auth_event(
            request, None, "TOKEN_REFRESH_FAILED", "Неудачное обновление сессии: refresh token не передан",
            {"reason": "missing_refresh_token"}
        )
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="No refresh token provided"
        )
    
    refresh_token = auth_header.split(" ")[1]
    
    try:
        # Decode refresh token
        payload = auth.jwt.decode(refresh_token, auth.SECRET_KEY, algorithms=[auth.ALGORITHM])
        
        if payload.get("type") != "refresh":
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid token type"
            )
        
        user_id = payload.get("sub")
        if not user_id:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid token"
            )
        
        # Check if refresh token exists in database
        refresh_token_hash = auth.hash_token(refresh_token)
        session = db.query(models.UserSession).filter(
            models.UserSession.refresh_token == refresh_token_hash,
            models.UserSession.is_active == True
        ).first()
        
        if not session:
            _audit_auth_event(
                request, int(user_id), "TOKEN_REFRESH_FAILED", "Неудачное обновление сессии: сессия не найдена или уже отозвана",
                {"reason": "session_not_found", "token_user_id": int(user_id)}
            )
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Session not found or expired"
            )
        
        # Check if session has expired
        if session.expires_at < datetime.now(timezone.utc):
            session.is_active = False
            db.commit()
            _audit_auth_event(
                request, session.user_id, "TOKEN_REFRESH_FAILED", "Сессия истекла и была деактивирована",
                {"reason": "session_expired", "session_id": session.id}, session.id
            )
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Session expired"
            )
        
        user = db.query(models.User).filter(models.User.user_id == int(user_id),
            models.User.deleted_at.is_(None),
        ).first()
        if not user or not user.is_active:
            session.is_active = False
            db.commit()
            _audit_auth_event(
                request, int(user_id), "TOKEN_REFRESH_FAILED", "Сессия отклонена: пользователь не найден или неактивен",
                {"reason": "user_not_found_or_inactive", "session_id": session.id}, session.id
            )
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="User not found or inactive"
            )

        # Get client info
        ip_address = request.client.host if request.client else None
        user_agent = request.headers.get("user-agent", None)
        is_remember_me = bool(getattr(session, "remember_me", False))
        
        # Create new session tokens
        new_tokens = auth.create_session_tokens(
            user_id=int(user_id),
            db=db,
            remember_me=is_remember_me,
            ip_address=ip_address,
            user_agent=user_agent,
            device_info=None
        )
        
        # Deactivate old session
        session.is_active = False
        db.commit()

        _audit_auth_event(
            request, int(user_id), "TOKEN_REFRESH", f"Сессия обновлена для пользователя {user.full_name or user.email or user.phone}",
            {"old_session_id": session.id, "remember_me": is_remember_me}, session.id
        )
        return new_tokens
        
    except auth.jwt.JWTError:
        _audit_auth_event(
            request, None, "TOKEN_REFRESH_FAILED", "Неудачное обновление сессии: невалидный refresh token",
            {"reason": "invalid_refresh_token"}
        )
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid refresh token"
        )


@router.post("/logout")
def logout(
    request: Request,
    current_user: models.User = Depends(auth.get_current_user),
    db: Session = Depends(database.get_db)
):
    """Logout by deactivating current session"""
    # Get current token from header
    auth_header = request.headers.get("Authorization")
    if auth_header and auth_header.startswith("Bearer "):
        token = auth_header.split(" ")[1]
        token_hash = auth.hash_token(token)
        
        # Deactivate session
        session = db.query(models.UserSession).filter(
            models.UserSession.token_hash == token_hash
        ).first()
        
        if session:
            session.is_active = False
            db.commit()
            _audit_auth_event(
                request, current_user.user_id, "LOGOUT", f"Выход из системы: {current_user.full_name or current_user.email or current_user.phone}",
                {"session_id": session.id}, session.id
            )
    
    return {"message": "Successfully logged out"}


@router.get("/sessions", response_model=list)
def get_user_sessions(
    current_user: models.User = Depends(auth.get_current_user),
    db: Session = Depends(database.get_db)
):
    """Get all active sessions for current user"""
    sessions = db.query(models.UserSession).filter(
        models.UserSession.user_id == current_user.user_id,
        models.UserSession.is_active == True
    ).all()
    
    return [
        {
            "id": s.id,
            "ip_address": s.ip_address,
            "user_agent": s.user_agent,
            "device_info": s.device_info,
            "created_at": s.created_at,
            "expires_at": s.expires_at,
            "last_used_at": s.last_used_at,
            "is_current": True  # Would need to compare with current token
        }
        for s in sessions
    ]


@router.delete("/sessions/{session_id}")
def revoke_session(
    session_id: int,
    request: Request,
    current_user: models.User = Depends(auth.get_current_user),
    db: Session = Depends(database.get_db)
):
    """Revoke a specific session"""
    session = db.query(models.UserSession).filter(
        models.UserSession.id == session_id,
        models.UserSession.user_id == current_user.user_id
    ).first()
    
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")
    
    session.is_active = False
    db.commit()

    _audit_auth_event(
        request, current_user.user_id, "SESSION_REVOKE", f"Сессия #{session_id} отозвана пользователем {current_user.full_name or current_user.email or current_user.phone}",
        {"revoked_session_id": session_id}, session_id
    )
    return {"message": "Session revoked"}