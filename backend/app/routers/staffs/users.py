from fastapi import APIRouter, Depends, HTTPException, status, BackgroundTasks, Request
from datetime import datetime, timezone
from sqlalchemy.orm import Session, joinedload
from typing import List, Optional
from app.database import get_db, SessionLocal
from app.models import User, Role, UserSession
from app.schemas import UserCreate, UserUpdate, UserResponse
from app.security import hash_password
from app.phone_utils import normalize_phone
from app.audit_logger import log_action, get_client_ip
from app.auth import get_current_user
from app.security import require_admin

router = APIRouter(prefix="/admin/company/users", tags=["Users"])


def _user_contact_label(email: Optional[str], phone: Optional[str] = None) -> str:
    if email:
        return email
    if phone:
        return phone
    return "без email"


@router.get("/", response_model=List[UserResponse])
def get_users(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_admin()),
):
    # Показываем всех живых сотрудников, включая администраторов; удалённые скрыты.
    return db.query(User).options(
        joinedload(User.role_rel).joinedload(Role.permissions)
    ).filter(User.deleted_at.is_(None)).all()


@router.get("/{user_id}", response_model=UserResponse)
def get_user(
    user_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_admin()),
):
    user = db.query(User).options(
        joinedload(User.role_rel).joinedload(Role.permissions)
    ).filter(
        User.user_id == user_id,
        User.deleted_at.is_(None),
    ).first()
    if not user:
        raise HTTPException(status_code=404, detail="Пользователь не найден")
    return user


@router.post("/", response_model=UserResponse, status_code=status.HTTP_201_CREATED)
def create_user(
    user_data: UserCreate,
    background_tasks: BackgroundTasks,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_admin())
):
    # Нормализация телефона
    normalized_phone = normalize_phone(user_data.phone)
    if not normalized_phone:
        raise HTTPException(status_code=400, detail="Неверный формат телефона")
    
    # Проверка уникальности email (если указан)
    if user_data.email and db.query(User).filter(User.email == user_data.email).first():
        raise HTTPException(status_code=400, detail="Пользователь с таким email уже существует")
    
    # Проверка уникальности телефона (используем нормализованный)
    if db.query(User).filter(User.phone == normalized_phone).first():
        raise HTTPException(status_code=400, detail="Пользователь с таким телефоном уже существует")

    if user_data.role_id is not None:
        db_role = db.query(Role).filter(Role.id == user_data.role_id).first()
        if not db_role:
            raise HTTPException(status_code=400, detail="Роль не найдена")

    if user_data.role_id is None and not (user_data.is_admin or user_data.is_director):
        raise HTTPException(
            status_code=400,
            detail="Для сотрудника без супердоступа роль обязательна"
        )

    # Хеширование пароля
    hashed_password = hash_password(user_data.password)

    # Создание пользователя
    db_user = User(
        email=user_data.email,
        phone=normalized_phone,  # Сохраняем нормализованный телефон
        password_hash=hashed_password,
        full_name=user_data.full_name,
        birth_date=user_data.birth_date,
        is_admin=user_data.is_admin,
        is_director=user_data.is_director,
        role_id=user_data.role_id,
        is_active=True
    )
    db.add(db_user)
    db.commit()
    db.refresh(db_user)

    # Асинхронное логирование создания пользователя с детальной информацией
    summary = f"Создал сотрудника: {user_data.full_name} ({_user_contact_label(user_data.email, normalized_phone)})"
    
    from app.audit_logger import log_detailed_action
    background_tasks.add_task(
        log_detailed_action,
        db=SessionLocal(),
        user_id=current_user.user_id,
        action="CREATE",
        entity_type="user",
        entity_id=db_user.user_id,
        details={"email": user_data.email, "full_name": user_data.full_name},
        summary=summary,
        client_name=user_data.full_name,
        ip_address=get_client_ip(request),
        user_agent=request.headers.get("user-agent")
    )

    return db_user


@router.put("/{user_id}", response_model=UserResponse)
def update_user(
    user_id: int,
    user_data: UserUpdate,
    background_tasks: BackgroundTasks,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_admin())
):
    db_user = db.query(User).filter(
        User.user_id == user_id,
        User.deleted_at.is_(None),
    ).first()
    if not db_user:
        raise HTTPException(status_code=404, detail="Пользователь не найден")
    was_admin = bool(db_user.is_admin)
    was_active = bool(db_user.is_active)

    # Если обновляется роль — проверить её существование
    if user_data.role_id is not None:
        db_role = db.query(Role).filter(Role.id == user_data.role_id).first()
        if not db_role:
            raise HTTPException(status_code=400, detail="Роль не найдена")
        db_user.role_id = user_data.role_id

    # Обновление полей
    update_data = user_data.dict(exclude_unset=True)

    if "email" in update_data:
        new_email = update_data["email"]
        if new_email and db.query(User).filter(
            User.email == new_email,
            User.user_id != user_id,
        ).first():
            raise HTTPException(status_code=400, detail="Пользователь с таким email уже существует")

    for key, value in update_data.items():
        if key == "password" and value is not None:
            # Хешировать новый пароль
            setattr(db_user, "password_hash", hash_password(value))
        elif key == "phone" and value is not None:
            # Нормализовать телефон
            normalized = normalize_phone(value)
            if not normalized:
                raise HTTPException(status_code=400, detail="Неверный формат телефона")
            setattr(db_user, "phone", normalized)
        elif key != "password" and key != "role_id":
            setattr(db_user, key, value)

    if db_user.role_id is None and not (db_user.is_admin or db_user.is_director):
        raise HTTPException(
            status_code=400,
            detail="Для сотрудника без супердоступа роль обязательна"
        )

    if user_id == current_user.user_id and (not db_user.is_admin or not db_user.is_active):
        raise HTTPException(
            status_code=400,
            detail="Нельзя снять права или деактивировать собственный аккаунт"
        )
    if was_admin and was_active and (not db_user.is_admin or not db_user.is_active):
        other_admins = db.query(User).filter(
            User.user_id != user_id,
            User.is_admin == True,
            User.is_active == True,
            User.deleted_at.is_(None),
        ).count()
        if other_admins == 0:
            raise HTTPException(
                status_code=400,
                detail="Нельзя оставить систему без активного администратора"
            )

    db.commit()
    db.refresh(db_user)

    # Асинхронное логирование обновления пользователя с детальной информацией
    summary = f"Изменил сотрудника: {db_user.full_name} ({_user_contact_label(db_user.email, db_user.phone)})"
    
    from app.audit_logger import log_detailed_action
    background_tasks.add_task(
        log_detailed_action,
        db=SessionLocal(),
        user_id=current_user.user_id,
        action="UPDATE",
        entity_type="user",
        entity_id=user_id,
        details={"email": db_user.email, "full_name": db_user.full_name},
        summary=summary,
        client_name=db_user.full_name,
        ip_address=get_client_ip(request),
        user_agent=request.headers.get("user-agent")
    )

    return db_user


@router.delete("/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_user(
    user_id: int,
    background_tasks: BackgroundTasks,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_admin())
):
    db_user = db.query(User).filter(
        User.user_id == user_id,
        User.deleted_at.is_(None),
    ).first()
    if not db_user:
        raise HTTPException(status_code=404, detail="Пользователь не найден")
    if user_id == current_user.user_id:
        raise HTTPException(status_code=400, detail="Нельзя удалить собственный аккаунт")
    if db_user.is_admin:
        other_admins = db.query(User).filter(
            User.user_id != user_id,
            User.is_admin == True,
            User.is_active == True,
            User.deleted_at.is_(None),
        ).count()
        if other_admins == 0:
            raise HTTPException(status_code=400, detail="Нельзя удалить последнего активного администратора")

    # Сохраняем информацию перед удалением для логирования
    user_email = db_user.email
    user_full_name = db_user.full_name
    user_phone = db_user.phone

    # Мягкое удаление: бизнес-документы и аудит сохраняют автора, FK не разрушаются.
    db_user.deleted_at = datetime.now(timezone.utc)
    db_user.is_active = False
    db.query(UserSession).filter(
        UserSession.user_id == user_id,
        UserSession.is_active == True,
    ).update({"is_active": False}, synchronize_session=False)
    db.commit()

    # Асинхронное логирование удаления пользователя с детальной информацией
    summary = f"Удалил сотрудника: {user_full_name} ({_user_contact_label(user_email, user_phone)})"
    
    from app.audit_logger import log_detailed_action
    background_tasks.add_task(
        log_detailed_action,
        db=SessionLocal(),
        user_id=current_user.user_id,
        action="DELETE",
        entity_type="user",
        entity_id=user_id,
        details={"email": user_email, "full_name": user_full_name},
        summary=summary,
        client_name=user_full_name,
        ip_address=get_client_ip(request),
        user_agent=request.headers.get("user-agent")
    )

    return