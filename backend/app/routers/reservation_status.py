from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from typing import List
from app import models, schemas, database
from app.security import require_permission

router = APIRouter(
    prefix="/admin/reservation-status",
    tags=["reservation-status"]
)

@router.get("/", response_model=List[schemas.ReservationStatusBase])
def get_reservation_statuses(
    db: Session = Depends(database.get_db),
    current_user = Depends(require_permission('reservations:view')),
):
    """
    Получить все возможные статусы бронирований.
    """
    statuses = db.query(models.ReservationStatus).all()
    statuses_by_name = {}
    for status in statuses:
        if isinstance(status.status_name, str):
            statuses_by_name.setdefault(status.status_name.strip().lower(), status)

    canonical_statuses = [
        ("В ожидании", ["в ожидании"]),
        ("Подтверждено", ["подтверждено"]),
        ("В работе", ["в работе"]),
        ("Завершено", ["завершено", "закрыт"]),
        ("Отменено", ["отменено", "отменён", "отменен"]),
    ]

    result = []
    for display_name, aliases in canonical_statuses:
        status = next((statuses_by_name[alias] for alias in aliases if alias in statuses_by_name), None)
        if status:
            result.append(schemas.ReservationStatusBase(id=status.id, status_name=display_name))
    return result