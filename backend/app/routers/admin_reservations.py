import logging
from fastapi import APIRouter, Depends, HTTPException, status, BackgroundTasks, Request
from sqlalchemy.orm import Session, joinedload
from sqlalchemy import func
from typing import List, Optional
from datetime import datetime, timedelta, date
from app import models, schemas, database
from app.auth import get_current_user
from app.security import require_permission
from app.email_service import send_booking_confirmation_email
from app.audit_logger import log_action, get_client_ip
from app.database import SessionLocal
from app.promotion_utils import apply_selected_promotions_to_reservation, get_snapshot_gift_product_ids, get_snapshot_discount
from app.pricing_utils import calculate_bath_base_cost, calculate_extra_guest_cost
logger = logging.getLogger(__name__)


router = APIRouter(
    prefix="/admin/reservations",
    tags=["reservations"]
)


def _send_booking_confirmation_email_task(
    email: str,
    client_name: str,
    bath_name: str,
    start_datetime: datetime,
    end_datetime: datetime,
    guests: int,
    total_cost: float,
    products: Optional[List[dict]] = None,
    notes: Optional[str] = None,
) -> None:
    try:
        send_booking_confirmation_email(
            email=email,
            client_name=client_name,
            bath_name=bath_name,
            start_datetime=start_datetime,
            end_datetime=end_datetime,
            guests=guests,
            total_cost=total_cost,
            products=products,
            notes=notes,
        )
    except Exception as e:
        logger.info(f"Ошибка фоновой отправки email подтверждения брони: {e}")
def _is_closed_status(db: Session, status_id: int) -> bool:
    status_obj = db.query(models.ReservationStatus).filter(models.ReservationStatus.id == status_id).first()
    return bool(
        status_obj
        and isinstance(status_obj.status_name, str)
        and status_obj.status_name.strip().lower() in {"завершено", "закрыт", "completed", "closed"}
    )


def _is_cancelled_status(db: Session, status_id: int) -> bool:
    status_obj = db.query(models.ReservationStatus).filter(models.ReservationStatus.id == status_id).first()
    return bool(
        status_obj
        and isinstance(status_obj.status_name, str)
        and status_obj.status_name.strip().lower() in {"отменён", "отменен", "cancelled", "canceled"}
    )


def _validate_income_account(db: Session, account_id: Optional[int]) -> None:
    if account_id is None:
        return
    account = db.query(models.OrganizationAccount).filter(
        models.OrganizationAccount.id == account_id
    ).first()
    if not account:
        raise HTTPException(status_code=400, detail="Касса не найдена")


def _reservation_stock_rows(db: Session, reservation_id: int):
    return db.query(models.ReservationProduct).filter(
        models.ReservationProduct.reservation_id == reservation_id
    ).all()


def _return_reservation_stock(db: Session, reservation: models.Reservation) -> None:
    """Вернуть исчисляемые товары отменённой/удаляемой брони ровно один раз."""
    if reservation.stock_returned:
        return
    for rp in _reservation_stock_rows(db, reservation.reservation_id):
        product = db.query(models.Product).filter(
            models.Product.id == rp.product_id
        ).with_for_update().first()
        if product and product.is_countable:
            product.total_quantity = float(product.total_quantity or 0) + float(rp.quantity or 0)
    reservation.stock_returned = True


def _deduct_reservation_stock(db: Session, reservation: models.Reservation) -> None:
    """Повторно списать товары при выходе брони из отмены."""
    rows = _reservation_stock_rows(db, reservation.reservation_id)
    products = {}
    for rp in rows:
        product = db.query(models.Product).filter(
            models.Product.id == rp.product_id
        ).with_for_update().first()
        if product:
            products[rp.product_id] = product
    for rp in rows:
        product = products.get(rp.product_id)
        if not product or not product.is_countable:
            continue
        quantity = float(rp.quantity or 0)
        if float(product.total_quantity or 0) + 1e-9 < quantity:
            raise HTTPException(
                status_code=400,
                detail=f"Недостаточно товара {product.name} на складе для восстановления брони",
            )
    for rp in rows:
        product = products.get(rp.product_id)
        if product and product.is_countable:
            product.total_quantity = float(product.total_quantity or 0) - float(rp.quantity or 0)
    reservation.stock_returned = False


def _resolve_sale_price(item, product) -> float:
    """Цена продажи в брони: из запроса/записи, иначе текущая цена товара."""
    if item is not None and getattr(item, "price", None) is not None:
        return float(item.price)
    if item is not None and getattr(item, "sale_price", None) is not None:
        return float(item.sale_price)
    return float(product.price or 0)


def _reservation_product_response(rp) -> schemas.ReservationProductResponse:
    product = rp.product
    return schemas.ReservationProductResponse(
        product_id=product.id,
        name=product.name,
        quantity=rp.quantity,
        price=_resolve_sale_price(rp, product),
        unit_id=product.unit_id,
    )


def check_overlap(db: Session, bath_id: int, start: datetime, end: datetime, exclude_id: int = None):
    """
    Проверяет пересечение с существующими бронями, включая время на уборку после каждой.
    Время уборки берется из настроек (по умолчанию 30 минут).
    Использует FOR UPDATE для предотвращения race condition.
    """
    # Получаем время уборки из настроек
    cleaning_setting = db.query(models.Settings).filter(models.Settings.key == "cleaning_time_minutes").first()
    cleaning_minutes = cleaning_setting.value if cleaning_setting else 30
    
    query = db.query(models.Reservation).join(
        models.ReservationStatus,
        models.Reservation.status_id == models.ReservationStatus.id,
    ).filter(
        models.Reservation.bath_id == bath_id,
        models.Reservation.start_datetime < end,
        (models.Reservation.end_datetime + timedelta(minutes=cleaning_minutes)) > start,
        ~func.lower(models.ReservationStatus.status_name).in_(["отменён", "отменен", "cancelled", "canceled"]),
    ).with_for_update(skip_locked=True)  # Блокировка для предотвращения race condition
    
    if exclude_id:
        query = query.filter(models.Reservation.reservation_id != exclude_id)
    return query.first()


@router.get("/", response_model=List[schemas.ReservationResponse])
def get_reservations(
    date: str = None,
    date_from: str = None,
    date_to: str = None,
    bath_id: int = None,
    status: str = None,
    db: Session = Depends(database.get_db),
    current_user: models.User = Depends(require_permission('reservations:view'))
):
    query = db.query(models.Reservation).options(
        joinedload(models.Reservation.status_rel),
        joinedload(models.Reservation.reservation_products).joinedload(models.ReservationProduct.product)
    )

    if date is not None:
        try:
            if "T" in date:
                target_date = datetime.fromisoformat(date.split('T')[0]).date()
            else:
                target_date = datetime.strptime(date, "%Y-%m-%d").date()
        except ValueError:
            raise HTTPException(status_code=400, detail="Invalid date format. Use YYYY-MM-DD")

        start_of_day = datetime.combine(target_date, datetime.min.time())
        end_of_day = datetime.combine(target_date, datetime.max.time())

        # Используем логику пересечения: бронь пересекается с днем, если
        # она начинается ДО конца дня и заканчивается ПОСЛЕ начала дня
        query = query.filter(
            models.Reservation.start_datetime < end_of_day,
            models.Reservation.end_datetime > start_of_day
        )

    # Диапазон дат (для недельного календаря): пересечение интервалов
    if date_from is not None or date_to is not None:
        try:
            range_start = datetime.strptime(date_from, "%Y-%m-%d").date() if date_from else None
            range_end = datetime.strptime(date_to, "%Y-%m-%d").date() if date_to else None
        except ValueError:
            raise HTTPException(status_code=400, detail="Invalid date format. Use YYYY-MM-DD")
        if range_start:
            query = query.filter(
                models.Reservation.end_datetime > datetime.combine(range_start, datetime.min.time())
            )
        if range_end:
            query = query.filter(
                models.Reservation.start_datetime < datetime.combine(range_end, datetime.max.time())
            )

    if bath_id is not None:
        query = query.filter(models.Reservation.bath_id == bath_id)
    
    if status is not None:
        query = query.join(models.ReservationStatus).filter(models.ReservationStatus.status_name == status)

    reservations = query.all()

    for res in reservations:
        # Товары — только если объект существует
        res.products = [
            _reservation_product_response(rp)
            for rp in res.reservation_products
            if rp.product is not None
        ]
        
        # Статус
        res.status = res.status_rel.status_name if res.status_rel else "Неизвестный"

    return reservations


@router.post("/", response_model=schemas.ReservationResponse, status_code=status.HTTP_201_CREATED)
def create_reservation(
    reservation: schemas.ReservationCreate,
    background_tasks: BackgroundTasks,
    request: Request,
    db: Session = Depends(database.get_db),
    current_user: models.User = Depends(require_permission('reservations:create', 'reservations:manage'))
):
    # 1. Проверяем, существует ли баня
    bath = db.query(models.Bath).filter(models.Bath.bath_id == reservation.bath_id).first()
    if not bath:
        raise HTTPException(status_code=404, detail="Баня не найдена")

    # 2. Проверяем, существует ли статус
    status_obj = db.query(models.ReservationStatus).filter(models.ReservationStatus.id == reservation.status_id).first()
    if not status_obj:
        raise HTTPException(status_code=400, detail=f"Статус с ID {reservation.status_id} не найден")

    # 3. Парсим даты
    try:
        start_dt = datetime.fromisoformat(reservation.start_datetime)
        end_dt = datetime.fromisoformat(reservation.end_datetime)
    except ValueError:
        raise HTTPException(status_code=400, detail="Неверный формат даты. Используйте ISO: YYYY-MM-DDTHH:MM:SS")

    if start_dt >= end_dt:
        raise HTTPException(status_code=400, detail="Время окончания должно быть позже начала")

    # 5. Рассчитываем стоимость бани по оплачиваемой длительности
    paid_duration_hours = (end_dt - start_dt).total_seconds() / 3600
    min_booking_hours = max(1, int(getattr(bath, "min_booking_hours", 1) or 1))
    if paid_duration_hours < min_booking_hours:
        raise HTTPException(
            status_code=400,
            detail=f"Минимальная длительность брони для бани \"{bath.name}\" — {min_booking_hours} ч."
        )
    hourly_rate_override = None
    if reservation.hourly_rate is not None:
        if reservation.hourly_rate < 0:
            raise HTTPException(status_code=400, detail="Цена за час не может быть отрицательной")
        hourly_rate_override = int(reservation.hourly_rate)
    bath_base_cost, hourly_rate = calculate_bath_base_cost(
        bath, start_dt, end_dt, hourly_rate_override=hourly_rate_override
    )
    extra_guest_cost = calculate_extra_guest_cost(bath, reservation.guests, paid_duration_hours)
    bath_cost = bath_base_cost + extra_guest_cost

    # 5.1 Применяем акции: бонусное время + подарочные товары + скидки
    try:
        end_dt, applied_promos, promo_snapshot, effective_products = apply_selected_promotions_to_reservation(
            db,
            bath,
            start_dt=start_dt,
            end_dt=end_dt,
            guests=reservation.guests,
            bath_cost=bath_cost,
            products=reservation.products or [],
            promotion_ids=reservation.promotion_ids,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    applied_promo_ids = [int(p.id) for p in applied_promos]
    promotion_discount = get_snapshot_discount(promo_snapshot)

    initial_cancelled = _is_cancelled_status(db, reservation.status_id)
    _validate_income_account(db, reservation.income_account_id)

    # 4. Проверяем пересечения уже с учётом бонусного времени
    if not initial_cancelled:
        overlap = check_overlap(db, reservation.bath_id, start_dt, end_dt)
        if overlap:
            raise HTTPException(status_code=400, detail="Бронь пересекается с существующей")

    total_cost = max(0, bath_cost - promotion_discount)

    # 5.2 Стоимость товаров (подарки по акции — 0 ₽)
    if effective_products:
        product_ids = [p.product_id for p in effective_products]
        products = db.query(models.Product).filter(models.Product.id.in_(product_ids)).all()
        product_map = {p.id: p for p in products}
        for item in effective_products:
            product = product_map.get(item.product_id)
            if not product:
                raise HTTPException(status_code=400, detail=f"Товар с ID {item.product_id} не найден")
            if product.is_countable and product.total_quantity < item.quantity:
                raise HTTPException(status_code=400, detail=f"Недостаточно товара {product.name} на складе")
            total_cost += _resolve_sale_price(item, product) * item.quantity

    prepayment = reservation.prepayment or 0
    if prepayment < 0:
        raise HTTPException(status_code=400, detail="Предоплата не может быть отрицательной")
    if total_cost > 0 and prepayment > total_cost:
        raise HTTPException(status_code=400, detail="Предоплата не может превышать сумму брони")

    # 6. Создаём бронь
    db_reservation = models.Reservation(
        bath_id=reservation.bath_id,
        start_datetime=start_dt,
        end_datetime=end_dt,
        client_name=reservation.client_name,
        client_phone=reservation.client_phone,
        client_email=reservation.client_email,
        prepayment=prepayment,
        notes=reservation.notes,
        guests=reservation.guests,
        total_cost=int(total_cost),
        hourly_rate=int(hourly_rate),
        status_id=reservation.status_id,
        income_account_id=reservation.income_account_id,
        applied_promotion_id=applied_promo_ids[0] if applied_promo_ids else None,
        applied_promotion_ids=applied_promo_ids or None,
        promotion_snapshot=promo_snapshot,
        stock_returned=initial_cancelled,
    )
    db.add(db_reservation)
    db.flush()

    if _is_closed_status(db, reservation.status_id):
        realization_doc = models.RealizationDocument(
            date=date.today(),
            reservation_id=db_reservation.reservation_id,
            bath_id=db_reservation.bath_id,
            client_name=db_reservation.client_name,
            client_phone=db_reservation.client_phone,
            total_amount=db_reservation.total_cost,
            account_id=reservation.income_account_id,
            created_by_user_id=current_user.user_id,
        )
        db.add(realization_doc)
        db.flush()
        if effective_products:
            for item in effective_products:
                product = db.query(models.Product).filter(models.Product.id == item.product_id).first()
                if product:
                    db.add(models.RealizationDocumentItem(
                        document_id=realization_doc.id,
                        product_id=item.product_id,
                        quantity=item.quantity,
                        price=_resolve_sale_price(item, product)
                    ))

    # 7. Сохраняем товары и списываем со склада (резервирование)
    if effective_products:
        for item in effective_products:
            product = db.query(models.Product).filter(models.Product.id == item.product_id).first()
            if not product:
                raise HTTPException(status_code=400, detail=f"Товар с ID {item.product_id} не найден")
            if product.is_countable and not initial_cancelled:
                if product.total_quantity < item.quantity:
                    raise HTTPException(status_code=400, detail=f"Недостаточно товара {product.name} на складе")
                product.total_quantity -= item.quantity
            db.add(models.ReservationProduct(
                reservation_id=db_reservation.reservation_id,
                product_id=item.product_id,
                quantity=item.quantity,
                sale_price=_resolve_sale_price(item, product),
            ))

    db.commit()
    db.refresh(db_reservation)

    # === ФОРМИРУЕМ ОТВЕТ ВРУЧНУЮ ===
    response_products = []
    if effective_products:
        for item in effective_products:
            product = db.query(models.Product).filter(models.Product.id == item.product_id).first()
            if product:
                response_products.append(
                    schemas.ReservationProductResponse(
                        product_id=product.id,
                        name=product.name,
                        quantity=item.quantity,
                        price=_resolve_sale_price(item, product),
                        unit_id=product.unit_id
                    )
                )

    # === EMAIL ПОДТВЕРЖДЕНИЯ (фон, не блокирует HTTP-ответ) ===
    if reservation.client_email:
        products_for_email = []
        if effective_products:
            for item in effective_products:
                product = db.query(models.Product).filter(models.Product.id == item.product_id).first()
                if product:
                    products_for_email.append({
                        'name': product.name,
                        'quantity': item.quantity,
                        'price': _resolve_sale_price(item, product)
                    })
        background_tasks.add_task(
            _send_booking_confirmation_email_task,
            reservation.client_email,
            reservation.client_name,
            bath.name,
            start_dt,
            end_dt,
            reservation.guests,
            total_cost,
            products_for_email or None,
            reservation.notes,
        )

    # Асинхронное логирование создания бронирования с детальной информацией
    # Получить название бани
    bath = db.query(models.Bath).filter(models.Bath.bath_id == db_reservation.bath_id).first()
    
    # Сформировать список товаров
    product_names = []
    if effective_products:
        for item in effective_products:
            product = db.query(models.Product).filter(models.Product.id == item.product_id).first()
            if product:
                product_names.append(f"{product.name} x{item.quantity}")
    
    product_list_str = ", ".join(product_names) if product_names else None
    
    # Человеко-читаемое описание
    start_dt = db_reservation.start_datetime
    summary = f"Создал бронь на {start_dt.strftime('%d.%m.%Y %H:%M')}, баня: {bath.name if bath else 'Не указано'}, клиент: {reservation.client_name}"
    if product_list_str:
        summary += f", товары: {product_list_str}"
    if promo_snapshot:
        summary += f", акция: {promo_snapshot.get('name')}"
    
    from app.audit_logger import log_detailed_action
    background_tasks.add_task(
        log_detailed_action,
        db=SessionLocal(),
        user_id=current_user.user_id,
        action="CREATE",
        entity_type="reservation",
        entity_id=db_reservation.reservation_id,
        details={"client_name": reservation.client_name, "bath_id": reservation.bath_id},
        summary=summary,
        bath_name=bath.name if bath else None,
        client_name=reservation.client_name,
        event_datetime=start_dt,
        product_list=product_list_str,
        ip_address=get_client_ip(request),
        user_agent=request.headers.get("user-agent")
    )

    return schemas.ReservationResponse(
        reservation_id=db_reservation.reservation_id,
        bath_id=db_reservation.bath_id,
        start_datetime=db_reservation.start_datetime,
        end_datetime=db_reservation.end_datetime,
        client_name=db_reservation.client_name,
        client_phone=db_reservation.client_phone,
        client_email=db_reservation.client_email,
        prepayment=db_reservation.prepayment or 0,
        notes=db_reservation.notes,
        guests=db_reservation.guests,
        total_cost=db_reservation.total_cost,
        hourly_rate=db_reservation.hourly_rate,
        status=status_obj.status_name,
        status_id=db_reservation.status_id,
        income_account_id=db_reservation.income_account_id,
        applied_promotion_id=db_reservation.applied_promotion_id,
        applied_promotion_ids=db_reservation.applied_promotion_ids,
        promotion_snapshot=db_reservation.promotion_snapshot,
        products=response_products,
    )


@router.get("/{id}", response_model=schemas.ReservationResponse)
def get_reservation(
    id: int,
    db: Session = Depends(database.get_db),
    current_user: models.User = Depends(require_permission('reservations:view'))
):
    reservation = db.query(models.Reservation)\
        .options(
            joinedload(models.Reservation.status_rel),
            joinedload(models.Reservation.reservation_products).joinedload(models.ReservationProduct.product)
        )\
        .filter(models.Reservation.reservation_id == id)\
        .first()
    
    if not reservation:
        raise HTTPException(status_code=404, detail="Бронь не найдена")

    reservation.products = [
        _reservation_product_response(rp)
        for rp in reservation.reservation_products
        if rp.product is not None
    ]
    reservation.status = reservation.status_rel.status_name

    return reservation


@router.put("/{id}", response_model=schemas.ReservationResponse)
def update_reservation(
    id: int,
    reservation: schemas.ReservationUpdate,
    background_tasks: BackgroundTasks,
    request: Request,
    db: Session = Depends(database.get_db),
    current_user: models.User = Depends(require_permission('reservations:edit', 'reservations:manage'))
):
    # Debug logging
    logger.info(f"\n=== UPDATE RESERVATION REQUEST ===")
    logger.info(f"Reservation ID: {id}")
    logger.info(f"Update data: {reservation.model_dump(exclude_unset=True)}")
    logger.info(f"==================================\n")
    try:
        db_reservation = db.query(models.Reservation).filter(models.Reservation.reservation_id == id).first()
        if not db_reservation:
            logger.info(f"❌ Reservation {id} not found")
            raise HTTPException(status_code=404, detail="Бронь не найдена")
        
        logger.info(f"✅ Found reservation: {db_reservation.client_name}")
        # Сохраняем старые значения для сравнения
        old_status_id = db_reservation.status_id
        old_bath_id = db_reservation.bath_id
        old_start_datetime = db_reservation.start_datetime
        old_end_datetime = db_reservation.end_datetime
        old_total_cost = float(db_reservation.total_cost or 0)
        old_income_account_id = db_reservation.income_account_id
        old_prepayment = db_reservation.prepayment or 0
        old_notes = db_reservation.notes
        logger.info(f"Old values: status={old_status_id}, bath={old_bath_id}")
        old_status_obj = db.query(models.ReservationStatus).filter(
            models.ReservationStatus.id == old_status_id
        ).first()
        old_status_name = old_status_obj.status_name if old_status_obj else None

        # Обновляем основные поля (только те, что переданы)
        update_data = reservation.model_dump(exclude_unset=True)
        
        # Обновляем простые поля
        for key, value in update_data.items():
            if key not in ['guests', 'status_id', 'products', 'start_datetime', 'end_datetime', 'income_account_id']:
                if value is not None:
                    setattr(db_reservation, key, value)
                    logger.info(f"Updated {key} = {value}")
        if "income_account_id" in update_data:
            _validate_income_account(db, update_data["income_account_id"])
            db_reservation.income_account_id = update_data["income_account_id"]

        # Обработка guests - используем переданное или оставляем текущее
        if reservation.guests is not None:
            db_reservation.guests = reservation.guests
            logger.info(f"Updated guests = {reservation.guests}")
        current_guests = db_reservation.guests

        # Обработка status_id
        status_obj = None
        if reservation.status_id is not None:
            status_obj = db.query(models.ReservationStatus).filter(models.ReservationStatus.id == reservation.status_id).first()
            if not status_obj:
                logger.info(f"❌ Status {reservation.status_id} not found")
                raise HTTPException(status_code=400, detail=f"Статус с ID {reservation.status_id} не найден")

            # Проверяем откат из статуса "закрыт": разрешено только админам и директорам
            if reservation.status_id != old_status_id:
                if old_status_name and old_status_name.strip().lower() in {"завершено", "закрыт", "completed", "closed"}:
                    if not (current_user.is_admin or current_user.is_director):
                        logger.info(f"❌ User {current_user.user_id} cannot revert closed reservation {id}")
                        raise HTTPException(
                            status_code=403,
                            detail="Только администратор или директор может вернуть закрытую бронь в работу"
                        )
                    # Финансовая компенсация: при выводе из "закрыт" создаем расход
                    # на сумму закрытия, чтобы оборот в финансах не дублировался.
                    # Используем отрицательную сумму в realization_document; на витрине
                    # финансов такие записи отображаются как "расход".
                    if old_total_cost > 0:
                        reversal_doc = models.RealizationDocument(
                            date=date.today(),
                            reservation_id=id,
                            bath_id=old_bath_id,
                            client_name=db_reservation.client_name,
                            client_phone=db_reservation.client_phone,
                            total_amount=-abs(old_total_cost),
                            account_id=old_income_account_id,
                            created_by_user_id=current_user.user_id,
                        )
                        db.add(reversal_doc)
                        logger.info("✅ Added reversal realization document for closed-status revert")
            db_reservation.status_id = reservation.status_id
            logger.info(f"Updated status_id = {reservation.status_id}")
        # Закрытие обрабатываем после пересчёта товаров/склада (см. ниже)
        new_status_id = reservation.status_id if reservation.status_id is not None else old_status_id
        closing_now = (
            _is_closed_status(db, new_status_id) and old_status_id != new_status_id
        )
        old_cancelled = _is_cancelled_status(db, old_status_id)
        new_cancelled = _is_cancelled_status(db, new_status_id)

        # Обработка дат - используем текущие значения если не переданы новые
        start_dt = db_reservation.start_datetime
        end_dt = db_reservation.end_datetime
        logger.info(f"\nProcessing dates...")
        logger.info(f"Current start_dt: {start_dt}, end_dt: {end_dt}")
        if reservation.start_datetime:
            try:
                start_dt = datetime.fromisoformat(reservation.start_datetime)
                logger.info(f"New start_dt: {start_dt}")
            except ValueError:
                logger.info(f"❌ Invalid start_datetime format: {reservation.start_datetime}")
                raise HTTPException(status_code=400, detail="Неверный формат даты начала")
        if reservation.end_datetime:
            try:
                end_dt = datetime.fromisoformat(reservation.end_datetime)
                logger.info(f"New end_dt: {end_dt}")
            except ValueError:
                logger.info(f"❌ Invalid end_datetime format: {reservation.end_datetime}")
                raise HTTPException(status_code=400, detail="Неверный формат даты окончания")

        should_recalc = bool(
            reservation.start_datetime
            or reservation.end_datetime
            or reservation.guests is not None
            or reservation.products is not None
            or reservation.bath_id is not None
            or reservation.hourly_rate is not None
        )

        # Проверяем даты только если они были изменены или это не обновление статуса
        if reservation.start_datetime or reservation.end_datetime or not reservation.status_id or should_recalc:
            logger.info(f"Validating dates: {start_dt} < {end_dt}")
            if start_dt >= end_dt:
                logger.info(f"❌ End time must be after start time")
                raise HTTPException(status_code=400, detail="Время окончания должно быть позже начала")

            bath = db.query(models.Bath).filter(models.Bath.bath_id == db_reservation.bath_id).first()
            if not bath:
                raise HTTPException(status_code=500, detail="Баня, связанная с бронью, не найдена")

            paid_duration_hours = (end_dt - start_dt).total_seconds() / 3600
            min_booking_hours = max(1, int(getattr(bath, "min_booking_hours", 1) or 1))
            if paid_duration_hours < min_booking_hours:
                raise HTTPException(
                    status_code=400,
                    detail=f"Минимальная длительность брони для бани \"{bath.name}\" — {min_booking_hours} ч."
                )

            time_or_bath_changed = bool(
                reservation.start_datetime
                or reservation.end_datetime
                or reservation.bath_id is not None
            )
            hourly_rate_override = None
            if reservation.hourly_rate is not None:
                if reservation.hourly_rate < 0:
                    raise HTTPException(status_code=400, detail="Цена за час не может быть отрицательной")
                hourly_rate_override = int(reservation.hourly_rate)

            if hourly_rate_override is not None:
                bath_base_cost, hourly_rate = calculate_bath_base_cost(
                    bath, start_dt, end_dt, hourly_rate_override=hourly_rate_override
                )
            elif time_or_bath_changed or db_reservation.hourly_rate is None:
                bath_base_cost, hourly_rate = calculate_bath_base_cost(
                    bath, start_dt, end_dt, hourly_rate_override=None
                )
            else:
                hourly_rate = int(db_reservation.hourly_rate)
                bath_base_cost = int(hourly_rate * paid_duration_hours)

            db_reservation.hourly_rate = int(hourly_rate)
            extra_guest_cost = calculate_extra_guest_cost(bath, current_guests, paid_duration_hours)
            bath_cost = bath_base_cost + extra_guest_cost

            products_for_promo = reservation.products if reservation.products is not None else []
            # Если товары не переданы — берём текущие из БД как «оплачиваемые»
            if reservation.products is None:
                products_for_promo = [
                    type("P", (), {
                        "product_id": rp.product_id,
                        "quantity": rp.quantity,
                        "price": rp.sale_price,
                    })()
                    for rp in db_reservation.reservation_products
                    # Исключаем прошлые подарки: цена 0 и были в snapshot
                ]
                gift_ids = get_snapshot_gift_product_ids(db_reservation.promotion_snapshot)
                products_for_promo = [
                    p for p in products_for_promo
                    if p.product_id not in gift_ids or (p.price is not None and float(p.price) > 0)
                ]

            promo_ids_for_apply = reservation.promotion_ids
            if promo_ids_for_apply is None and db_reservation.applied_promotion_ids:
                promo_ids_for_apply = db_reservation.applied_promotion_ids

            try:
                end_dt, applied_promos, promo_snapshot, effective_products = apply_selected_promotions_to_reservation(
                    db,
                    bath,
                    start_dt=start_dt,
                    end_dt=end_dt,
                    guests=current_guests,
                    bath_cost=bath_cost,
                    products=products_for_promo,
                    promotion_ids=promo_ids_for_apply,
                )
            except ValueError as exc:
                raise HTTPException(status_code=400, detail=str(exc))
            applied_promo_ids = [int(p.id) for p in applied_promos]
            promotion_discount = get_snapshot_discount(promo_snapshot)

            if reservation.start_datetime or reservation.end_datetime or reservation.bath_id or applied_promo_ids:
                overlap = check_overlap(db, db_reservation.bath_id, start_dt, end_dt, exclude_id=id)
                if overlap:
                    raise HTTPException(status_code=400, detail="Бронь пересекается с существующей")

            db_reservation.start_datetime = start_dt
            db_reservation.end_datetime = end_dt
            db_reservation.applied_promotion_id = applied_promo_ids[0] if applied_promo_ids else None
            db_reservation.applied_promotion_ids = applied_promo_ids or None
            db_reservation.promotion_snapshot = promo_snapshot

            if should_recalc:
                total_cost = max(0, bath_cost - promotion_discount)
                if effective_products:
                    product_ids = [p.product_id for p in effective_products]
                    products = db.query(models.Product).filter(models.Product.id.in_(product_ids)).all()
                    product_map = {p.id: p for p in products}
                    for item in effective_products:
                        product = product_map.get(item.product_id)
                        if not product:
                            raise HTTPException(status_code=400, detail=f"Товар с ID {item.product_id} не найден")
                        total_cost += _resolve_sale_price(item, product) * item.quantity

                db_reservation.total_cost = int(total_cost)

                # Синхронизируем склад по дельте (старые qty уже могли быть списаны при создании)
                old_rows = db.query(models.ReservationProduct).filter(
                    models.ReservationProduct.reservation_id == id
                ).all()
                old_qty_map = {rp.product_id: rp.quantity for rp in old_rows}
                new_qty_map = {item.product_id: item.quantity for item in effective_products}
                affected_ids = set(old_qty_map) | set(new_qty_map)
                if affected_ids and not old_cancelled:
                    products_for_stock = db.query(models.Product).filter(
                        models.Product.id.in_(affected_ids)
                    ).all()
                    stock_map = {p.id: p for p in products_for_stock}
                    for pid in affected_ids:
                        product = stock_map.get(pid)
                        if not product or not product.is_countable:
                            continue
                        delta = new_qty_map.get(pid, 0) - old_qty_map.get(pid, 0)
                        if delta > 0:
                            if product.total_quantity < delta:
                                raise HTTPException(
                                    status_code=400,
                                    detail=f"Недостаточно товара {product.name} на складе",
                                )
                            product.total_quantity -= delta
                        elif delta < 0:
                            product.total_quantity += -delta

                # Обновляем товары (включая подарки акции)
                db.query(models.ReservationProduct).filter(
                    models.ReservationProduct.reservation_id == id
                ).delete()
                for item in effective_products:
                    product = db.query(models.Product).filter(models.Product.id == item.product_id).first()
                    if not product:
                        raise HTTPException(status_code=400, detail=f"Товар с ID {item.product_id} не найден")
                    db.add(models.ReservationProduct(
                        reservation_id=id,
                        product_id=item.product_id,
                        quantity=item.quantity,
                        sale_price=_resolve_sale_price(item, product),
                    ))
                logger.info(f"✅ Products and promotion updated")
        # Старый блок обновления товаров без акций — пропущен (обработан выше)

        current_prepayment = db_reservation.prepayment or 0
        if current_prepayment < 0:
            raise HTTPException(status_code=400, detail="Предоплата не может быть отрицательной")
        if db_reservation.total_cost > 0 and current_prepayment > db_reservation.total_cost:
            raise HTTPException(status_code=400, detail="Предоплата не может превышать сумму брони")

        # Смена отмены выполняется после актуализации состава брони.
        # Активная бронь держит товары списанными; отменённая — нет.
        if old_cancelled != new_cancelled:
            db.flush()
            if new_cancelled:
                _return_reservation_stock(db, db_reservation)
            else:
                _deduct_reservation_stock(db, db_reservation)

        # Документ реализации после актуализации товаров и склада
        # (списание уже сделано при создании/редактировании брони)
        if closing_now:
            db.flush()
            reservation_products = db.query(models.ReservationProduct).filter(
                models.ReservationProduct.reservation_id == id
            ).all()
            realization_doc = models.RealizationDocument(
                date=date.today(),
                reservation_id=id,
                bath_id=db_reservation.bath_id,
                client_name=db_reservation.client_name,
                client_phone=db_reservation.client_phone,
                total_amount=db_reservation.total_cost,
                account_id=db_reservation.income_account_id,
                created_by_user_id=current_user.user_id,
            )
            db.add(realization_doc)
            db.flush()
            for rp in reservation_products:
                product = db.query(models.Product).filter(
                    models.Product.id == rp.product_id
                ).first()
                if product:
                    db.add(models.RealizationDocumentItem(
                        document_id=realization_doc.id,
                        product_id=rp.product_id,
                        quantity=rp.quantity,
                        price=_resolve_sale_price(rp, product),
                    ))
            logger.info("✅ Realization document created on close")
        logger.info(f"\nCommitting to database...")
        db.commit()
        db.refresh(db_reservation)
        logger.info(f"✅ Reservation {id} updated successfully\n")
        # === ФОРМИРУЕМ ОТВЕТ ВРУЧНУЮ ===
        # Всегда получаем актуальные товары из базы
        response_products = []
        for rp in db_reservation.reservation_products:
            if rp.product:
                response_products.append(_reservation_product_response(rp))

        # === EMAIL ОБ ИЗМЕНЕНИИ (фон, не блокирует HTTP-ответ) ===
        if db_reservation.client_email and (reservation.start_datetime or reservation.end_datetime or
                                             reservation.guests or reservation.products or reservation.bath_id):
            bath_for_email = db.query(models.Bath).filter(models.Bath.bath_id == db_reservation.bath_id).first()
            products_for_email = []
            for rp in db_reservation.reservation_products:
                if rp.product:
                    products_for_email.append({
                        'name': rp.product.name,
                        'quantity': rp.quantity,
                        'price': _resolve_sale_price(rp, rp.product)
                    })
            background_tasks.add_task(
                _send_booking_confirmation_email_task,
                db_reservation.client_email,
                db_reservation.client_name,
                bath_for_email.name if bath_for_email else "Не указано",
                db_reservation.start_datetime,
                db_reservation.end_datetime,
                db_reservation.guests,
                db_reservation.total_cost,
                products_for_email or None,
                db_reservation.notes,
            )

        status_name = (status_obj or db.query(models.ReservationStatus)
                       .filter(models.ReservationStatus.id == db_reservation.status_id)
                       .first()).status_name

        # Асинхронное логирование обновления бронирования с детальной информацией
        bath = db.query(models.Bath).filter(models.Bath.bath_id == db_reservation.bath_id).first()
        
        # Сформировать список товаров
        product_names = []
        for rp in db_reservation.reservation_products:
            if rp.product:
                product_names.append(f"{rp.product.name} x{rp.quantity}")
        
        product_list_str = ", ".join(product_names) if product_names else None
        
        # Человеко-читаемое описание
        start_dt = db_reservation.start_datetime
        end_dt = db_reservation.end_datetime
        summary = f"Изменил бронь #{id} на {start_dt.strftime('%d.%m.%Y %H:%M')}-{end_dt.strftime('%H:%M')}, баня: {bath.name if bath else 'Не указано'}, клиент: {db_reservation.client_name}"
        if product_list_str:
            summary += f", товары: {product_list_str}"

        changed_details = {}
        if old_status_id != db_reservation.status_id:
            changed_details["status"] = {"from": old_status_name, "to": status_name}
        if old_prepayment != (db_reservation.prepayment or 0):
            changed_details["prepayment"] = {
                "from": old_prepayment,
                "to": db_reservation.prepayment or 0,
                "delta": (db_reservation.prepayment or 0) - old_prepayment,
            }
        if old_notes != db_reservation.notes:
            changed_details["notes"] = {"from": old_notes, "to": db_reservation.notes}
        if old_income_account_id != db_reservation.income_account_id:
            changed_details["income_account_id"] = {"from": old_income_account_id, "to": db_reservation.income_account_id}
        if old_start_datetime != db_reservation.start_datetime:
            changed_details["start_datetime"] = {"from": str(old_start_datetime), "to": str(db_reservation.start_datetime)}
        if old_end_datetime != db_reservation.end_datetime:
            changed_details["end_datetime"] = {"from": str(old_end_datetime), "to": str(db_reservation.end_datetime)}
        if old_total_cost != float(db_reservation.total_cost or 0):
            changed_details["total_cost"] = {"from": old_total_cost, "to": db_reservation.total_cost}

        prepayment_delta = (db_reservation.prepayment or 0) - old_prepayment
        payment_only_update = set(update_data.keys()).issubset({"status_id", "prepayment", "notes"}) and prepayment_delta > 0
        if payment_only_update:
            summary = f"Принял оплату {prepayment_delta} ₽ по брони #{id}, клиент: {db_reservation.client_name}. Всего оплачено: {db_reservation.prepayment or 0} ₽"
        
        from app.audit_logger import log_detailed_action
        background_tasks.add_task(
            log_detailed_action,
            db=SessionLocal(),
            user_id=current_user.user_id,
            action="UPDATE",
            entity_type="reservation",
            entity_id=id,
            details={
                "client_name": db_reservation.client_name,
                "changes": changed_details,
                "payment_delta": prepayment_delta if prepayment_delta else None,
                "submitted_fields": sorted(update_data.keys()),
            },
            summary=summary,
            bath_name=bath.name if bath else None,
            client_name=db_reservation.client_name,
            event_datetime=start_dt,
            product_list=product_list_str,
            ip_address=get_client_ip(request),
            user_agent=request.headers.get("user-agent")
        )

        return schemas.ReservationResponse(
            reservation_id=db_reservation.reservation_id,
            bath_id=db_reservation.bath_id,
            start_datetime=db_reservation.start_datetime,
            end_datetime=db_reservation.end_datetime,
            client_name=db_reservation.client_name,
            client_phone=db_reservation.client_phone,
            client_email=db_reservation.client_email,
            prepayment=db_reservation.prepayment or 0,
            notes=db_reservation.notes,
            guests=db_reservation.guests,
            total_cost=db_reservation.total_cost,
            hourly_rate=db_reservation.hourly_rate,
            status=status_name,
            status_id=db_reservation.status_id,
            income_account_id=db_reservation.income_account_id,
            applied_promotion_id=db_reservation.applied_promotion_id,
            applied_promotion_ids=db_reservation.applied_promotion_ids,
            promotion_snapshot=db_reservation.promotion_snapshot,
            products=response_products,
        )
    
    except HTTPException:
        # Re-raise HTTP exceptions as-is
        raise
    except Exception as e:
        # Catch any other unexpected errors
        logger.info(f"\n❌ Unexpected error updating reservation {id}:")
        logger.info(f"Error: {e}")
        import traceback
        logger.exception("Unexpected error")
        raise HTTPException(status_code=500, detail=f"Внутренняя ошибка сервера: {str(e)}")


@router.delete("/{id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_reservation(
    id: int,
    background_tasks: BackgroundTasks,
    request: Request,
    db: Session = Depends(database.get_db),
    current_user: models.User = Depends(require_permission('reservations:delete', 'reservations:manage'))
):
    reservation = db.query(models.Reservation).filter(models.Reservation.reservation_id == id).first()
    if not reservation:
        raise HTTPException(status_code=404, detail="Бронь не найдена")

    bath = db.query(models.Bath).filter(models.Bath.bath_id == reservation.bath_id).first()
    start_dt = reservation.start_datetime
    end_dt = reservation.end_datetime
    client_name = reservation.client_name
    bath_name = bath.name if bath else None
    bath_id = reservation.bath_id
    summary = (
        f"Удалил бронь #{id} на {start_dt.strftime('%d.%m.%Y %H:%M')}-"
        f"{end_dt.strftime('%H:%M')}, баня: {bath_name or 'Не указано'}, клиент: {client_name}"
    )
    details = {
        "reservation_id": id,
        "client_name": client_name,
        "bath_id": bath_id,
        "bath_name": bath_name,
        "start_datetime": start_dt.isoformat() if start_dt else None,
        "end_datetime": end_dt.isoformat() if end_dt else None,
        "status_id": reservation.status_id,
    }

    has_realization = db.query(models.RealizationDocument).filter(
        models.RealizationDocument.reservation_id == id
    ).first()
    if has_realization or _is_closed_status(db, reservation.status_id):
        raise HTTPException(
            status_code=409,
            detail=(
                "Нельзя удалить бронь с финансовым документом реализации. "
                "Сначала верните её в работу или отмените через смену статуса — так сохранится финансовая история."
            ),
        )

    # Отвязываем заявки с сайта, чтобы не потерять их из-за FK.
    linked_bookings = db.query(models.Booking).filter(models.Booking.reservation_id == id).all()
    for booking in linked_bookings:
        booking.reservation_id = None

    # Товары возвращаются максимум один раз; для уже отменённой брони флаг предотвращает двойной возврат.
    _return_reservation_stock(db, reservation)

    db.delete(reservation)
    db.commit()

    from app.audit_logger import log_detailed_action
    background_tasks.add_task(
        log_detailed_action,
        db=SessionLocal(),
        user_id=current_user.user_id,
        action="DELETE",
        entity_type="reservation",
        entity_id=id,
        details=details,
        summary=summary,
        bath_name=bath_name,
        client_name=client_name,
        event_datetime=start_dt,
        ip_address=get_client_ip(request),
        user_agent=request.headers.get("user-agent")
    )

    return None