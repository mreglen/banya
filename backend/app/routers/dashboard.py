# app/routers/dashboard.py

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session, joinedload
from sqlalchemy import func, extract
from datetime import timedelta, date
from typing import List, Dict, Any

from app import models, database
from app.auth import get_current_user

router = APIRouter(prefix="/dashboard", tags=["dashboard"])


@router.get("/statistics")
def get_dashboard_statistics(
    db: Session = Depends(database.get_db),
    _current_user: models.User = Depends(get_current_user),
) -> Dict[str, Any]:
    """Получить статистику для дашборда"""
    
    today = date.today()
    start_of_week = today - timedelta(days=today.weekday())
    start_of_month = today.replace(day=1)
    
    # Статистика бронирований
    reservations_today = db.query(models.Reservation).filter(
        func.date(models.Reservation.start_datetime) == today
    ).count()
    
    reservations_this_week = db.query(models.Reservation).filter(
        func.date(models.Reservation.start_datetime) >= start_of_week
    ).count()
    
    reservations_this_month = db.query(models.Reservation).filter(
        func.date(models.Reservation.start_datetime) >= start_of_month
    ).count()
    
    # Доход сегодня
    revenue_today = db.query(func.coalesce(func.sum(models.Reservation.total_cost), 0)).filter(
        func.date(models.Reservation.start_datetime) == today
    ).scalar()
    
    # Доход за неделю
    revenue_this_week = db.query(func.coalesce(func.sum(models.Reservation.total_cost), 0)).filter(
        func.date(models.Reservation.start_datetime) >= start_of_week
    ).scalar()
    
    # Доход за месяц
    revenue_this_month = db.query(func.coalesce(func.sum(models.Reservation.total_cost), 0)).filter(
        func.date(models.Reservation.start_datetime) >= start_of_month
    ).scalar()
    
    # Количество бань
    total_baths = db.query(models.Bath).count()
    
    # Заявки с сайта (непрочитанные)
    unread_bookings = db.query(models.Booking).filter(
        models.Booking.is_read == False
    ).count()
    
    # Всего заявок с сайта
    total_bookings = db.query(models.Booking).count()

    bookings_this_month = db.query(models.Booking).filter(
        func.date(models.Booking.created_at) >= start_of_month
    ).count()
    
    return {
        "reservations": {
            "today": reservations_today,
            "this_week": reservations_this_week,
            "this_month": reservations_this_month,
        },
        "revenue": {
            "today": revenue_today,
            "this_week": revenue_this_week,
            "this_month": revenue_this_month,
        },
        "baths": {
            "total": total_baths,
        },
        "bookings": {
            "unread": unread_bookings,
            "total": total_bookings,
            "this_month": bookings_this_month,
        }
    }


@router.get("/revenue-chart")
def get_revenue_chart_data(
    period: str = "month",
    db: Session = Depends(database.get_db),
    _current_user: models.User = Depends(get_current_user),
) -> List[Dict[str, Any]]:
    """Получить данные для графика дохода за выбранный период"""
    
    end_date = date.today()
    chart_data = []
    
    if period == "day":
        # Доход по часам за сегодня
        start_date = end_date
        revenue_by_hour = db.query(
            extract('hour', models.Reservation.start_datetime).label('hour'),
            func.coalesce(func.sum(models.Reservation.total_cost), 0).label('revenue')
        ).filter(
            func.date(models.Reservation.start_datetime) == end_date
        ).group_by(
            extract('hour', models.Reservation.start_datetime)
        ).all()
        
        rev_dict = {int(row.hour): row.revenue for row in revenue_by_hour}
        for h in range(24):
            chart_data.append({
                "date": f"{h:02d}:00",
                "revenue": rev_dict.get(h, 0)
            })
            
    elif period == "year":
        # Доход по месяцам за последние 12 месяцев
        start_date = (end_date.replace(day=1) - timedelta(days=335)).replace(day=1)
        revenue_by_month = db.query(
            extract('year', models.Reservation.start_datetime).label('year'),
            extract('month', models.Reservation.start_datetime).label('month'),
            func.coalesce(func.sum(models.Reservation.total_cost), 0).label('revenue')
        ).filter(
            func.date(models.Reservation.start_datetime) >= start_date
        ).group_by(
            'year', 'month'
        ).all()
        
        rev_dict = {(int(row.year), int(row.month)): row.revenue for row in revenue_by_month}
        
        curr = start_date
        month_names = ["Янв", "Фев", "Мар", "Апр", "Май", "Июн", "Июл", "Авг", "Сен", "Окт", "Ноя", "Дек"]
        for _ in range(12):
            chart_data.append({
                "date": month_names[curr.month - 1],
                "revenue": rev_dict.get((curr.year, curr.month), 0)
            })
            # Переход к следующему месяцу
            if curr.month == 12:
                curr = curr.replace(year=curr.year + 1, month=1)
            else:
                curr = curr.replace(month=curr.month + 1)
                
    else:
        # По умолчанию - по дням (week или month)
        days = 7 if period == "week" else 30
        start_date = end_date - timedelta(days=days - 1)
        
        revenue_by_day = db.query(
            func.date(models.Reservation.start_datetime).label('date'),
            func.coalesce(func.sum(models.Reservation.total_cost), 0).label('revenue')
        ).filter(
            func.date(models.Reservation.start_datetime) >= start_date
        ).group_by(
            func.date(models.Reservation.start_datetime)
        ).all()
        
        rev_dict = {str(row.date): row.revenue for row in revenue_by_day}
        curr = start_date
        while curr <= end_date:
            date_str = str(curr)
            chart_data.append({
                "date": curr.strftime("%d.%m"),
                "revenue": rev_dict.get(date_str, 0)
            })
            curr += timedelta(days=1)
            
    return chart_data


@router.get("/reservations-chart")
def get_reservations_chart_data(
    days: int = 30,
    db: Session = Depends(database.get_db),
    _current_user: models.User = Depends(get_current_user),
) -> List[Dict[str, Any]]:
    """Получить данные для графика бронирований за последние N дней"""
    
    end_date = date.today()
    start_date = end_date - timedelta(days=days - 1)
    
    # Получаем количество бронирований по дням
    reservations_by_day = db.query(
        func.date(models.Reservation.start_datetime).label('date'),
        func.count(models.Reservation.reservation_id).label('count')
    ).filter(
        func.date(models.Reservation.start_datetime) >= start_date,
        func.date(models.Reservation.start_datetime) <= end_date
    ).group_by(
        func.date(models.Reservation.start_datetime)
    ).order_by(
        func.date(models.Reservation.start_datetime)
    ).all()
    
    # Преобразуем в dict для быстрого доступа
    reservations_dict = {str(row.date): row.count for row in reservations_by_day}
    
    # Создаем полный список дат
    chart_data = []
    current_date = start_date
    while current_date <= end_date:
        date_str = str(current_date)
        chart_data.append({
            "date": current_date.strftime("%d.%m"),
            "count": reservations_dict.get(date_str, 0),
            "full_date": date_str
        })
        current_date += timedelta(days=1)
    
    return chart_data


@router.get("/bookings-chart")
def get_bookings_chart_data(
    days: int = 30,
    db: Session = Depends(database.get_db),
    _current_user: models.User = Depends(get_current_user),
) -> List[Dict[str, Any]]:
    """Получить данные для графика заявок с сайта за последние N дней"""
    
    end_date = date.today()
    start_date = end_date - timedelta(days=days - 1)
    
    # Получаем количество заявок по дням
    bookings_by_day = db.query(
        func.date(models.Booking.created_at).label('date'),
        func.count(models.Booking.booking_id).label('count')
    ).filter(
        func.date(models.Booking.created_at) >= start_date,
        func.date(models.Booking.created_at) <= end_date
    ).group_by(
        func.date(models.Booking.created_at)
    ).order_by(
        func.date(models.Booking.created_at)
    ).all()
    
    # Преобразуем в dict для быстрого доступа
    bookings_dict = {str(row.date): row.count for row in bookings_by_day}
    
    # Создаем полный список дат
    chart_data = []
    current_date = start_date
    while current_date <= end_date:
        date_str = str(current_date)
        chart_data.append({
            "date": current_date.strftime("%d.%m"),
            "count": bookings_dict.get(date_str, 0),
            "full_date": date_str
        })
        current_date += timedelta(days=1)
    
    return chart_data


@router.get("/popular-baths")
def get_popular_baths(
    db: Session = Depends(database.get_db),
    _current_user: models.User = Depends(get_current_user),
) -> List[Dict[str, Any]]:
    """Получить самые популярные бани за последний месяц"""
    
    start_of_month = date.today().replace(day=1)
    
    # Получаем статистику по баням
    bath_stats = db.query(
        models.Bath.bath_id,
        models.Bath.name,
        func.count(models.Reservation.reservation_id).label('reservation_count'),
        func.coalesce(func.sum(models.Reservation.total_cost), 0).label('total_revenue')
    ).join(
        models.Reservation,
        models.Bath.bath_id == models.Reservation.bath_id
    ).filter(
        func.date(models.Reservation.start_datetime) >= start_of_month
    ).group_by(
        models.Bath.bath_id,
        models.Bath.name
    ).order_by(
        func.count(models.Reservation.reservation_id).desc()
    ).all()
    
    return [
        {
            "bath_id": stat.bath_id,
            "name": stat.name,
            "reservation_count": stat.reservation_count,
            "total_revenue": stat.total_revenue
        }
        for stat in bath_stats
    ]


@router.get("/recent-activity")
def get_recent_activity(
    limit: int = 10,
    db: Session = Depends(database.get_db),
    _current_user: models.User = Depends(get_current_user),
) -> List[Dict[str, Any]]:
    """Получить последнюю активность из audit logs"""
    
    activities = db.query(models.AuditLog).order_by(
        models.AuditLog.created_at.desc()
    ).limit(limit).all()
    
    result = []
    for activity in activities:
        result.append({
            "id": activity.id,
            "action": activity.action,
            "entity_type": activity.entity_type,
            "summary": activity.summary,
            "client_name": activity.client_name,
            "bath_name": activity.bath_name,
            "created_at": activity.created_at.isoformat() if activity.created_at else None,
            "user_id": activity.user_id
        })
    
    return result


@router.get("/workspace")
def get_workspace(
    db: Session = Depends(database.get_db),
    _current_user: models.User = Depends(get_current_user),
) -> Dict[str, Any]:
    """Рабочий стол: всё, что нужно администратору на сегодня, одним запросом."""
    from datetime import datetime as dt

    today = date.today()
    start_of_month = today.replace(day=1)
    day_start = dt.combine(today, dt.min.time())
    day_end = dt.combine(today, dt.max.time())

    # --- Брони на сегодня ---
    today_reservations = (
        db.query(models.Reservation)
        .options(joinedload(models.Reservation.status_rel), joinedload(models.Reservation.bath))
        .filter(
            models.Reservation.start_datetime < day_end,
            models.Reservation.end_datetime > day_start,
        )
        .order_by(models.Reservation.start_datetime)
        .all()
    )
    reservations_out = [
        {
            "reservation_id": r.reservation_id,
            "bath_name": r.bath.name if r.bath else None,
            "start_datetime": r.start_datetime.isoformat() if r.start_datetime else None,
            "end_datetime": r.end_datetime.isoformat() if r.end_datetime else None,
            "client_name": r.client_name,
            "status": r.status_rel.status_name if r.status_rel else None,
            "total_cost": r.total_cost,
            "prepayment": r.prepayment,
        }
        for r in today_reservations
    ]

    # --- Задачи, требующие действий ---
    unread_bookings = (
        db.query(models.Booking)
        .filter(models.Booking.is_read == False)  # noqa: E712
        .order_by(models.Booking.created_at.desc())
        .limit(20)
        .all()
    )
    bookings_out = [
        {
            "booking_id": b.booking_id,
            "name": b.name,
            "phone": b.phone,
            "date": b.date.strftime("%Y-%m-%d") if b.date else None,
            "start_time": b.start_time,
            "created_at": b.created_at.isoformat() if b.created_at else None,
        }
        for b in unread_bookings
    ]

    pending_request_items = (
        db.query(func.count(models.ProductRequestItem.id))
        .filter(models.ProductRequestItem.status == "pending")
        .scalar()
    ) or 0

    # Брони «в работе», которые уже должны были завершиться — надо закрыть
    in_progress_status = db.query(models.ReservationStatus).filter(
        func.lower(models.ReservationStatus.status_name) == "в работе"
    ).first()
    overdue_closing = 0
    if in_progress_status:
        overdue_closing = (
            db.query(func.count(models.Reservation.reservation_id))
            .filter(
                models.Reservation.status_id == in_progress_status.id,
                models.Reservation.end_datetime < dt.utcnow(),
            )
            .scalar()
        ) or 0

    # --- Деньги ---
    def _revenue_since(start_date):
        return float(
            db.query(func.coalesce(func.sum(models.Reservation.total_cost), 0))
            .join(models.ReservationStatus, models.Reservation.status_id == models.ReservationStatus.id)
            .filter(
                func.date(models.Reservation.start_datetime) >= start_date,
                func.lower(models.ReservationStatus.status_name).in_(["завершено", "закрыт"]),
            )
            .scalar()
            or 0
        )

    revenue = {
        "today": _revenue_since(today),
        "month": _revenue_since(start_of_month),
    }

    expense_month = float(
        db.query(func.coalesce(func.sum(models.EntranceDocument.total_amount), 0))
        .filter(
            models.EntranceDocument.status == "posted",
            models.EntranceDocument.date >= start_of_month,
        )
        .scalar()
        or 0
    )

    # --- Складские алерты ---
    low_stock = (
        db.query(models.Product)
        .filter(
            models.Product.is_countable == True,  # noqa: E712
            models.Product.min_stock > 0,
            models.Product.total_quantity <= models.Product.min_stock,
        )
        .order_by(models.Product.total_quantity)
        .limit(20)
        .all()
    )
    low_stock_out = [
        {
            "id": p.id,
            "name": p.name,
            "total_quantity": p.total_quantity,
            "min_stock": p.min_stock,
        }
        for p in low_stock
    ]

    return {
        "today_reservations": reservations_out,
        "tasks": {
            "unread_bookings": bookings_out,
            "pending_request_items": pending_request_items,
            "overdue_closing": overdue_closing,
        },
        "money": {
            "revenue": revenue,
            "expense_month": expense_month,
        },
        "low_stock": low_stock_out,
    }
