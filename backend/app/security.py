from passlib.context import CryptContext
from fastapi import Depends, HTTPException, status


pwd_context = CryptContext(schemes=["argon2"], deprecated="auto")

def hash_password(password: str) -> str:
    return pwd_context.hash(password)

def verify_password(plain_password: str, hashed_password: str) -> bool:
    return pwd_context.verify(plain_password, hashed_password)


def check_permission(user, required_permission_code: str):
    """Проверяет, есть ли у пользователя нужное право"""
    if not user:
        return False

    # Системный админ — все права
    if getattr(user, "is_admin", False):
        return True

    if required_permission_code and required_permission_code.startswith("administrator:"):
        return False

    # Права только по явному назначению роли (не авто для директора)
    explicit_only = {"bookings:notify"}
    if required_permission_code in explicit_only:
        permissions = getattr(user, "permissions", None)
        if permissions is None and getattr(user, "role_rel", None):
            permissions = getattr(user.role_rel, "permissions", [])
        if not permissions:
            return False
        return any(p.code == required_permission_code for p in permissions)

    if getattr(user, "is_director", False):
        return True

    permissions = getattr(user, "permissions", None)
    if permissions is None and getattr(user, "role_rel", None):
        permissions = getattr(user.role_rel, "permissions", [])

    if not permissions:
        return False
    return any(p.code == required_permission_code for p in permissions)


def require_permission(*permission_codes: str):
    """FastAPI dependency: пользователь должен иметь хотя бы одно из указанных прав."""
    from app.auth import get_current_user

    def dependency(current_user=Depends(get_current_user)):
        if not any(check_permission(current_user, code) for code in permission_codes):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Недостаточно прав"
            )
        return current_user

    return dependency


def require_admin():
    """FastAPI dependency: только системный администратор."""
    from app.auth import get_current_user

    def dependency(current_user=Depends(get_current_user)):
        if not getattr(current_user, "is_admin", False):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Доступ разрешен только администратору"
            )
        return current_user

    return dependency


def require_admin_or_director():
    """FastAPI dependency: только системный администратор или директор."""
    from app.auth import get_current_user

    def dependency(current_user=Depends(get_current_user)):
        if not (getattr(current_user, "is_admin", False) or getattr(current_user, "is_director", False)):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Доступ разрешен только администратору или директору"
            )
        return current_user

    return dependency