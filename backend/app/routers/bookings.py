# app/routers/bookings.py

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from sqlalchemy import func
from datetime import datetime, timedelta, timezone
from typing import List

from app import models, schemas, database
from app.security import require_permission

router = APIRouter(prefix="/bookings", tags=["bookings"])


@router.get("/availability")
def get_booking_availability(
    date: str,
    bath_id: int,
    days: int = 2,
    db: Session = Depends(database.get_db)
):
    try:
        start_date = datetime.strptime(date, "%Y-%m-%d")
    except ValueError:
        raise HTTPException(
            status_code=400,
            detail="Неверный формат даты. Используйте YYYY-MM-DD"
        )

    if days < 1 or days > 3:
        raise HTTPException(status_code=400, detail="Параметр days должен быть от 1 до 3")

    end_date = start_date + timedelta(days=days)

    reservations = (
        db.query(models.Reservation)
        .join(
            models.ReservationStatus,
            models.Reservation.status_id == models.ReservationStatus.id,
        )
        .filter(
            models.Reservation.bath_id == bath_id,
            models.Reservation.start_datetime < end_date,
            models.Reservation.end_datetime > start_date,
            ~func.lower(models.ReservationStatus.status_name).in_(["отменён", "отменен", "cancelled", "canceled"]),
        )
        .all()
    )

    return {
        "bath_id": bath_id,
        "date": date,
        "days": days,
        "occupied": [
            {
                "start_datetime": r.start_datetime.isoformat(),
                "end_datetime": r.end_datetime.isoformat(),
            }
            for r in reservations
        ],
    }

@router.post("/", response_model=schemas.BookingOut)
def create_booking(booking: schemas.BookingCreate, db: Session = Depends(database.get_db)):
    try:
        booking_date = datetime.strptime(booking.date, "%Y-%m-%d").date()
    except ValueError:
        raise HTTPException(
            status_code=400,
            detail="Неверный формат даты. Используйте YYYY-MM-DD"
        )

    if booking_date < datetime.now().date():
        raise HTTPException(status_code=400, detail="Нельзя создать заявку на прошедшую дату")

    bath = db.query(models.Bath).filter(models.Bath.bath_id == booking.bath_id).first()
    if not bath:
        raise HTTPException(status_code=404, detail="Баня не найдена")

    # Антидубль: повтор той же заявки в течение 5 минут (двойной клик / повтор отправки)
    phone_digits = "".join(ch for ch in (booking.phone or "") if ch.isdigit())
    recent_cutoff = datetime.now(timezone.utc) - timedelta(minutes=5)
    recent_candidates = (
        db.query(models.Booking)
        .filter(
            models.Booking.bath_id == booking.bath_id,
            models.Booking.date == booking_date,
            models.Booking.start_time == booking.start_time,
            models.Booking.duration_hours == booking.duration_hours,
            models.Booking.created_at >= recent_cutoff,
        )
        .order_by(models.Booking.created_at.desc())
        .limit(20)
        .all()
    )
    for existing in recent_candidates:
        existing_digits = "".join(ch for ch in (existing.phone or "") if ch.isdigit())
        if phone_digits and existing_digits and (
            phone_digits == existing_digits
            or phone_digits[-10:] == existing_digits[-10:]
        ):
            return {
                "booking_id": existing.booking_id,
                "bath_id": existing.bath_id,
                "date": existing.date.strftime("%Y-%m-%d"),
                "start_time": existing.start_time,
                "duration_hours": existing.duration_hours,
                "guests": existing.guests,
                "name": existing.name,
                "phone": existing.phone,
                "email": existing.email,
                "notes": existing.notes,
                "is_read": existing.is_read,
                "created_at": existing.created_at.isoformat() if existing.created_at else None,
                "bath": {
                    "bath_id": bath.bath_id,
                    "slug": bath.slug,
                    "name": bath.name,
                    "title": bath.title,
                    "cost_weekday": bath.cost_weekday,
                    "cost_weekend": bath.cost_weekend,
                                "time_tariffs": bath.time_tariffs,
                    "min_booking_hours": getattr(bath, "min_booking_hours", 1) or 1,
                    "description": bath.description,
                    "base_guests": bath.base_guests,
                    "extra_guest_price": bath.extra_guest_price,
                    "photos": [],
                    "promotions": [],
                },
            }

    db_booking = models.Booking(
        bath_id=booking.bath_id,
        date=booking_date,
        start_time=booking.start_time,
        duration_hours=booking.duration_hours,
        guests=booking.guests,
        name=booking.name,
        phone=booking.phone,
        email=booking.email,
        notes=booking.notes,
        is_read=False,
    )

    db.add(db_booking)
    db.commit()
    db.refresh(db_booking)

    return {
        "booking_id": db_booking.booking_id,
        "bath_id": db_booking.bath_id,
        "date": db_booking.date.strftime("%Y-%m-%d"),
        "start_time": db_booking.start_time,
        "duration_hours": db_booking.duration_hours,
        "guests": db_booking.guests,
        "name": db_booking.name,
        "phone": db_booking.phone,
        "email": db_booking.email,
        "notes": db_booking.notes,
        "is_read": db_booking.is_read,
        "created_at": db_booking.created_at.isoformat(),
        "bath": {
            "bath_id": bath.bath_id,
            "slug": bath.slug,
            "name": bath.name,
            "title": bath.title,
            "cost_weekday": bath.cost_weekday,
            "cost_weekend": bath.cost_weekend,
                "time_tariffs": bath.time_tariffs,
            "min_booking_hours": getattr(bath, "min_booking_hours", 1) or 1,
            "description": bath.description,
            "base_guests": bath.base_guests,
            "extra_guest_price": bath.extra_guest_price,
            "photos": [],
            "promotions": [],
        }
    }

@router.get("/", response_model=List[schemas.BookingOut])
def get_all_bookings(
    db: Session = Depends(database.get_db),
    current_user = Depends(require_permission('bookings:view')),
):
    bookings = db.query(models.Booking).order_by(models.Booking.created_at.desc()).all()
    
    result = []
    for booking in bookings:
        booking_data = {
            "booking_id": booking.booking_id,
            "bath_id": booking.bath_id,
            "date": booking.date.strftime("%Y-%m-%d"),
            "start_time": booking.start_time,
            "duration_hours": booking.duration_hours,
            "guests": booking.guests,
            "name": booking.name,
            "phone": booking.phone,
            "email": booking.email,
            "notes": booking.notes,
            "is_read": booking.is_read,
            "reservation_id": booking.reservation_id,
            "created_at": booking.created_at.isoformat(),
            "bath": {
                "bath_id": booking.bath.bath_id,
                "slug": booking.bath.slug,
                "name": booking.bath.name,
                "title": booking.bath.title,
                "cost_weekday": booking.bath.cost_weekday,
                "cost_weekend": booking.bath.cost_weekend,
                "time_tariffs": booking.bath.time_tariffs,
                "min_booking_hours": getattr(booking.bath, "min_booking_hours", 1) or 1,
                "description": booking.bath.description,
                "base_guests": booking.bath.base_guests,
                "extra_guest_price": booking.bath.extra_guest_price,
                "photos": [],
                "promotions": [],
            } if booking.bath else None,
        }
        result.append(booking_data)
    return result


@router.put("/{booking_id}/mark-read", status_code=status.HTTP_200_OK)
def mark_booking_as_read(
    booking_id: int,
    db: Session = Depends(database.get_db),
    current_user = Depends(require_permission('bookings:view')),
):
    booking = db.query(models.Booking).filter(models.Booking.booking_id == booking_id).first()
    if not booking:
        raise HTTPException(status_code=404, detail="Заявка не найдена")

    if not booking.is_read:
        booking.is_read = True
        db.commit()

    return {"booking_id": booking.booking_id, "is_read": booking.is_read}


@router.put("/{booking_id}/link-reservation", status_code=status.HTTP_200_OK)
def link_booking_to_reservation(
    booking_id: int,
    payload: dict,
    db: Session = Depends(database.get_db),
    current_user = Depends(require_permission('bookings:view')),
):
    """Привязать заявку с сайта к созданной брони (заявка обработана)."""
    booking = db.query(models.Booking).filter(models.Booking.booking_id == booking_id).first()
    if not booking:
        raise HTTPException(status_code=404, detail="Заявка не найдена")

    reservation_id = payload.get("reservation_id")
    reservation = db.query(models.Reservation).filter(
        models.Reservation.reservation_id == reservation_id
    ).first()
    if not reservation:
        raise HTTPException(status_code=404, detail="Бронь не найдена")

    booking.reservation_id = reservation_id
    booking.is_read = True
    db.commit()
    return {"booking_id": booking.booking_id, "reservation_id": reservation_id, "is_read": True}
