from fastapi import APIRouter, Depends, HTTPException, status, Request
from sqlalchemy.orm import Session, joinedload
from typing import List
from app.database import get_db
from app.models import Role, Permission, User
from app.schemas import RoleCreate, RoleResponse, RoleUpdate
from app.security import require_admin
from app.audit_logger import write_audit_log

router = APIRouter(prefix="/admin/company/role", tags=["Roles"])


def _audit_role(request: Request, current_user, action: str, role_id, summary: str, details=None):
    write_audit_log(
        user_id=current_user.user_id,
        action=action,
        entity_type="role",
        entity_id=role_id,
        details=details,
        summary=summary,
        ip_address=request.client.host if request.client else None,
        user_agent=request.headers.get("user-agent"),
    )

@router.get("/", response_model=List[RoleResponse])
def get_roles(
    db: Session = Depends(get_db),
    current_user = Depends(require_admin()),
):
    return db.query(Role).options(joinedload(Role.permissions)).all()

@router.post("/", response_model=RoleResponse, status_code=status.HTTP_201_CREATED)
def create_role(
    role_data: RoleCreate,
    request: Request,
    db: Session = Depends(get_db),
    current_user = Depends(require_admin()),
):
    if db.query(Role).filter(Role.name == role_data.name).first():
        raise HTTPException(status_code=400, detail="Роль с таким именем уже существует")

    permissions = []
    if role_data.permission_ids:
        permissions = db.query(Permission).filter(Permission.id.in_(role_data.permission_ids)).all()
        if len(permissions) != len(role_data.permission_ids):
            raise HTTPException(status_code=400, detail="Некоторые права не найдены")

    db_role = Role(name=role_data.name, permissions=permissions)
    db.add(db_role)
    db.commit()
    db.refresh(db_role)
    _audit_role(
        request, current_user, "CREATE", db_role.id,
        f"Создана роль {db_role.name}",
        {"name": db_role.name, "permissions": [p.name for p in permissions]},
    )
    return db_role

@router.put("/{id}", response_model=RoleResponse)
def update_role(
    id: int,
    role_data: RoleUpdate,
    request: Request,
    db: Session = Depends(get_db),
    current_user = Depends(require_admin()),
):
    db_role = db.query(Role).filter(Role.id == id).first()
    if not db_role:
        raise HTTPException(status_code=404, detail="Роль не найдена")

    old_name = db_role.name
    old_permissions = [p.name for p in db_role.permissions]
    if role_data.name is not None:
        if db.query(Role).filter(Role.name == role_data.name, Role.id != id).first():
            raise HTTPException(status_code=400, detail="Роль с таким именем уже существует")
        db_role.name = role_data.name

    if role_data.permission_ids is not None:
        permissions = db.query(Permission).filter(Permission.id.in_(role_data.permission_ids)).all()
        if len(permissions) != len(role_data.permission_ids):
            raise HTTPException(status_code=400, detail="Некоторые права не найдены")
        db_role.permissions = permissions

    db.commit()
    db.refresh(db_role)
    _audit_role(
        request, current_user, "UPDATE", db_role.id,
        f"Изменена роль {db_role.name}",
        {
            "name": {"from": old_name, "to": db_role.name},
            "permissions": {"from": old_permissions, "to": [p.name for p in db_role.permissions]},
        },
    )
    return db_role

@router.delete("/{id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_role(
    id: int,
    request: Request,
    db: Session = Depends(get_db),
    current_user = Depends(require_admin()),
):
    db_role = db.query(Role).filter(Role.id == id).first()
    if not db_role:
        raise HTTPException(status_code=404, detail="Роль не найдена")
    assigned_users = db.query(User).filter(
        User.role_id == id,
        User.deleted_at.is_(None),
    ).count()
    if assigned_users:
        raise HTTPException(
            status_code=409,
            detail=f"Нельзя удалить роль: она назначена сотрудникам ({assigned_users})"
        )
    role_snapshot = {
        "name": db_role.name,
        "permissions": [p.name for p in db_role.permissions],
    }
    db.delete(db_role)
    db.commit()
    _audit_role(
        request, current_user, "DELETE", id,
        f"Удалена роль {role_snapshot['name']}",
        role_snapshot,
    )
    return
