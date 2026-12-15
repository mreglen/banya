# -*- coding: utf-8 -*-
"""Заполнение локальной БД тестовыми данными."""
from datetime import date, datetime, timedelta

from dotenv import load_dotenv
load_dotenv()

from app.database import SessionLocal
from app.models import (
    Bath, Booking, Category, EntranceDocument, EntranceDocumentItem,
    ManualFinanceOperation, OrganizationAccount, OrganizationDetails,
    Permission, Product, ProductRequest, ProductRequestItem, Promotion,
    PromotionGiftProduct, BathPromotion, Reservation, ReservationProduct,
    ReservationStatus, Role, Settings, UnitOfMeasurement, User,
    WriteOffDocument, WriteOffDocumentItem,
)

db = SessionLocal()
today = date.today()


def dt(day_offset, hour, minute=0):
    d = today + timedelta(days=day_offset)
    return datetime(d.year, d.month, d.day, hour, minute)


try:
    # === 1. Статусы броней ===
    if db.query(ReservationStatus).count() == 0:
        for name in ['В ожидании', 'Подтверждено', 'В работе', 'Завершено', 'Отменено']:
            db.add(ReservationStatus(status_name=name))
        db.commit()
        print('1. Статусы созданы')
    statuses = {s.status_name: s.id for s in db.query(ReservationStatus).all()}

    # === 2. Бани ===
    if db.query(Bath).count() == 0:
        baths_data = [
            dict(slug='banya-na-drovah', name='Баня на дровах', title='Баня на дровах — классика',
                 cost_weekday=2000, cost_weekend=2500, min_booking_hours=2,
                 description='Традиционная русская баня на дровах с большой парной.',
                 base_guests=4, extra_guest_price=300),
            dict(slug='parnaya-lyuks', name='Парная люкс', title='Парная люкс — для компании',
                 cost_weekday=2500, cost_weekend=3000, min_booking_hours=2,
                 description='Просторная парная с комнатой отдыха и купелью.',
                 base_guests=6, extra_guest_price=400),
            dict(slug='kupel-s-baney', name='Купель с баней', title='Купель с баней — уединение',
                 cost_weekday=1800, cost_weekend=2200, min_booking_hours=1,
                 description='Небольшая уютная баня с купелью под открытым небом.',
                 base_guests=2, extra_guest_price=500),
        ]
        for data in baths_data:
            db.add(Bath(**data))
        db.commit()
        print('2. Бани созданы')
    baths = {b.slug: b for b in db.query(Bath).all()}
    bath_list = list(baths.values())

    # === 3. Единицы измерения ===
    if db.query(UnitOfMeasurement).count() == 0:
        for name, desc in [('Штуки', 'шт'), ('Литры', 'л'), ('Килограммы', 'кг'), ('Упаковки', 'уп')]:
            db.add(UnitOfMeasurement(name=name, description=desc))
        db.commit()
        print('3. Единицы измерения созданы')
    units = {u.name: u for u in db.query(UnitOfMeasurement).all()}

    # === 4. Категории и товары ===
    if db.query(Category).count() == 0:
        cat_drinks = Category(name='Напитки', is_visible_on_website=True)
        cat_bath = Category(name='Банные принадлежности', is_visible_on_website=True)
        cat_food = Category(name='Закуски', is_visible_on_website=True)
        cat_services = Category(name='Услуги', is_visible_on_website=False)
        db.add_all([cat_drinks, cat_bath, cat_food, cat_services])
        db.flush()

        products_data = [
            # (имя, категория, остаток, min_stock, закупка, цена, учётный, единица)
            ('Вода минеральная 1.5л', cat_drinks, 20, 6, 50, 100, True, 'Штуки'),
            ('Сок яблочный 1л', cat_drinks, 3, 6, 70, 140, True, 'Штуки'),
            ('Квас 1.5л', cat_drinks, 12, 4, 80, 160, True, 'Штуки'),
            ('Пиво разливное', cat_drinks, 8, 5, 120, 250, True, 'Литры'),
            ('Веник дубовый', cat_bath, 25, 5, 150, 350, True, 'Штуки'),
            ('Веник берёзовый', cat_bath, 18, 5, 130, 300, True, 'Штуки'),
            ('Шапка для бани', cat_bath, 2, 4, 200, 450, True, 'Штуки'),
            ('Простынь банная', cat_bath, 40, 10, 100, 200, True, 'Штуки'),
            ('Мыло дегтярное', cat_bath, 8, 10, 60, 120, True, 'Штуки'),
            ('Чипсы', cat_food, 15, 5, 80, 150, True, 'Упаковки'),
            ('Орешки солёные', cat_food, 0, 5, 90, 180, True, 'Упаковки'),
            ('Рыба вяленая', cat_food, 6, 3, 250, 500, True, 'Упаковки'),
            ('Парение с веником', cat_services, 0, 0, 0, 1500, False, 'Штуки'),
            ('Массаж медовый', cat_services, 0, 0, 0, 2000, False, 'Штуки'),
        ]
        for name, cat, qty, min_stock, purchase, price, countable, unit in products_data:
            db.add(Product(
                name=name, category_id=cat.id, total_quantity=qty, min_stock=min_stock,
                last_purchase_price=purchase, price=price, is_price_manual=True,
                is_countable=countable, unit_id=units[unit].id,
                is_visible_on_website=cat.is_visible_on_website,
            ))
        db.commit()
        print('4. Категории и товары созданы')
    products = {p.name: p for p in db.query(Product).all()}

    # === 5. Организация и кассы ===
    if db.query(OrganizationDetails).count() == 0:
        db.add(OrganizationDetails(
            id=1, address='г. Екатеринбург, ул. Банная, 1', phone='+7 (343) 344-87-55',
            inn='6670000000', kpp='667001001',
            requisites='ООО «Баня», ИНН 6670000000, КПП 667001001',
        ))
        db.commit()
        print('5. Реквизиты организации созданы')

    if db.query(OrganizationAccount).count() == 0:
        db.add_all([
            OrganizationAccount(name='Наличные', kind='cash'),
            OrganizationAccount(name='Карта / перевод', kind='card'),
            OrganizationAccount(name='QR оплата', kind='qr'),
        ])
        db.commit()
        print('5. Кассы созданы')
    accounts = {a.kind: a for a in db.query(OrganizationAccount).all()}

    # === 6. Настройки ===
    if db.query(Settings).count() == 0:
        for key, value, desc in [
            ('cleaning_time_minutes', 30, 'Время уборки после брони (мин)'),
            ('booking_interval_minutes', 30, 'Шаг бронирования (мин)'),
            ('markup_percent', 100, 'Наценка на товары (%)'),
        ]:
            db.add(Settings(key=key, value=value, description=desc))
        db.commit()
        print('6. Настройки созданы')

    admin = db.query(User).filter_by(email='admin@banya.ru').first()
    manager = db.query(User).filter_by(email='manager@banya.ru').first()

    # === 7. Права и роль менеджера ===
    if db.query(Permission).count() == 0:
        perms_data = [
            ('reservations:view', 'Просмотр броней', 'reservations'),
            ('reservations:create', 'Создание броней', 'reservations'),
            ('reservations:edit', 'Редактирование броней', 'reservations'),
            ('reservations:delete', 'Удаление броней', 'reservations'),
            ('reservations:manage', 'Управление бронями', 'reservations'),
            ('bookings:view', 'Просмотр заявок с сайта', 'bookings'),
            ('bookings:notify', 'Звук о заявках', 'bookings'),
            ('bookings:manage', 'Управление заявками', 'bookings'),
            ('baths:view', 'Просмотр бань', 'baths'),
            ('baths:manage', 'Управление банями', 'baths'),
            ('storage:view', 'Просмотр склада', 'storage'),
            ('storage:manage', 'Управление складом', 'storage'),
            ('documents:view', 'Просмотр документов', 'documents'),
            ('documents:create', 'Создание документов', 'documents'),
            ('documents:edit', 'Редактирование документов', 'documents'),
            ('documents:delete', 'Удаление документов', 'documents'),
            ('documents:manage', 'Управление документами', 'documents'),
            ('finance:view', 'Просмотр финансов', 'finance'),
            ('finance:manage', 'Управление финансами', 'finance'),
            ('promotions:view', 'Просмотр акций', 'promotions'),
            ('promotions:manage', 'Управление акциями', 'promotions'),
            ('staff:view', 'Просмотр сотрудников', 'staff'),
            ('staff:manage', 'Управление сотрудниками', 'staff'),
            ('administrator:roles', 'Роли и права', 'administrator'),
            ('administrator:audit', 'Журнал аудита', 'administrator'),
        ]
        for code, name, cat in perms_data:
            db.add(Permission(code=code, name=name, category=cat))
        db.commit()
        print('7. Права созданы')

    if manager and not manager.role_id:
        perms = db.query(Permission).filter(Permission.code.in_([
            'reservations:view', 'reservations:create', 'reservations:edit',
            'bookings:view', 'bookings:notify',
            'baths:view', 'storage:view', 'storage:manage',
            'documents:view', 'documents:create',
            'finance:view', 'promotions:view',
        ])).all()
        role = db.query(Role).filter_by(name='Менеджер').first()
        if not role:
            role = Role(name='Менеджер', permissions=perms)
            db.add(role)
            db.flush()
        manager.role_id = role.id
        db.commit()
        print('7. Роль «Менеджер» создана и назначена')

    # === 8. Брони ===
    if db.query(Reservation).count() == 0:
        cash_acc = accounts.get('cash')
        card_acc = accounts.get('card')
        res_data = [
            # (баня, день, час начала, длит., имя, телефон, статус, стоимость, предоплата, гости, касса)
            (bath_list[0], -2, 14, 3, 'Иван Петров', '+79120001001', 'закрыт', 6000, 2000, 4, cash_acc),
            (bath_list[1], -2, 18, 2, 'Мария Сидорова', '+79120001002', 'закрыт', 5000, 0, 5, card_acc),
            (bath_list[0], -1, 12, 4, 'Сергей Козлов', '+79120001003', 'закрыт', 8000, 3000, 6, cash_acc),
            (bath_list[2], -1, 17, 2, 'Анна Морозова', '+79120001004', 'отменён', 0, 0, 2, None),
            (bath_list[0], 0, 10, 3, 'Дмитрий Волков', '+79120001005', 'в работе', 6000, 2000, 4, cash_acc),
            (bath_list[1], 0, 18, 3, 'Елена Новикова', '+79120001006', 'в ожидании', 7500, 0, 6, None),
            (bath_list[2], 0, 20, 2, 'Павел Соколов', '+79120001007', 'в ожидании', 3600, 1000, 2, None),
            (bath_list[0], 1, 15, 2, 'Ольга Лебедева', '+79120001008', 'в ожидании', 4000, 0, 3, None),
            (bath_list[1], 2, 12, 4, 'Николай Фролов', '+79120001009', 'в ожидании', 10000, 2000, 8, None),
            (bath_list[0], 4, 16, 3, 'Татьяна Зимина', '+79120001010', 'в ожидании', 7500, 0, 5, None),
        ]
        created_res = []
        for bath, day, hour, dur, name, phone, st, cost, prepay, guests, acc in res_data:
            r = Reservation(
                bath_id=bath.bath_id,
                start_datetime=dt(day, hour),
                end_datetime=dt(day, hour + dur),
                client_name=name, client_phone=phone,
                prepayment=prepay, total_cost=cost, guests=guests,
                status_id=statuses[st],
                income_account_id=acc.id if acc else None,
                hourly_rate=bath.cost_weekday,
            )
            db.add(r)
            created_res.append((r, st))
        db.flush()

        # Товары в бронях
        res_products = [
            (created_res[0][0], [('Вода минеральная 1.5л', 2), ('Веник дубовый', 1)]),
            (created_res[2][0], [('Квас 1.5л', 2), ('Чипсы', 3), ('Веник берёзовый', 2)]),
            (created_res[4][0], [('Пиво разливное', 3), ('Рыба вяленая', 1), ('Простынь банная', 4)]),
            (created_res[5][0], [('Вода минеральная 1.5л', 4), ('Парение с веником', 1)]),
        ]
        for reservation, items in res_products:
            for prod_name, qty in items:
                p = products[prod_name]
                db.add(ReservationProduct(
                    reservation_id=reservation.reservation_id,
                    product_id=p.id, quantity=qty, sale_price=p.price,
                ))
        db.commit()
        print('8. Брони созданы')

    # === 9. Заявки с сайта ===
    if db.query(Booking).count() == 0:
        bookings_data = [
            (bath_list[0], 1, '14:00', 3, 4, 'Алексей Смирнов', '+79130002001', 'Хотим с веником, первый раз у вас'),
            (bath_list[1], 2, '19:00', 2, 6, 'Виктория Ким', '+79130002002', None),
            (bath_list[2], 3, '11:00', 2, 2, 'Игорь Данилов', '+79130002003', 'Нужна купель с холодной водой'),
        ]
        for bath, day, time_s, dur, guests, name, phone, notes in bookings_data:
            db.add(Booking(
                bath_id=bath.bath_id, date=today + timedelta(days=day),
                start_time=time_s, duration_hours=dur, guests=guests,
                name=name, phone=phone, notes=notes, is_read=False,
            ))
        db.commit()
        print('9. Заявки с сайта созданы')

    # === 10. Документы поступления ===
    if db.query(EntranceDocument).count() == 0:
        doc1 = EntranceDocument(
            date=today - timedelta(days=5), responsible_name='Администратор',
            comment='Закупка напитков', status='posted',
            account_id=accounts.get('cash').id, total_amount=0,
        )
        items1 = [('Вода минеральная 1.5л', 24, 50), ('Сок яблочный 1л', 12, 70), ('Квас 1.5л', 12, 80)]
        total = 0
        db.add(doc1)
        db.flush()
        for prod_name, qty, price in items1:
            db.add(EntranceDocumentItem(document_id=doc1.id, product_id=products[prod_name].id, quantity=qty, purchase_price=price))
            total += qty * price
        doc1.total_amount = total

        doc2 = EntranceDocument(
            date=today - timedelta(days=2), responsible_name='Администратор',
            comment='Банные принадлежности', status='posted',
            account_id=accounts.get('card').id, total_amount=0,
        )
        items2 = [('Веник дубовый', 20, 150), ('Веник берёзовый', 15, 130), ('Простынь банная', 30, 100)]
        total = 0
        db.add(doc2)
        db.flush()
        for prod_name, qty, price in items2:
            db.add(EntranceDocumentItem(document_id=doc2.id, product_id=products[prod_name].id, quantity=qty, purchase_price=price))
            total += qty * price
        doc2.total_amount = total
        db.commit()
        print('10. Поступления созданы')

    # === 11. Списания ===
    if db.query(WriteOffDocument).count() == 0:
        wo = WriteOffDocument(
            date=today - timedelta(days=1), reason='bath_needs',
            comment='Веники для парной', status='posted', created_by_user_id=admin.user_id if admin else None,
        )
        db.add(wo)
        db.flush()
        db.add(WriteOffDocumentItem(document_id=wo.id, product_id=products['Веник дубовый'].id, quantity=2))
        db.commit()
        print('11. Списание создано')

    # === 12. Заявка на товар ===
    if db.query(ProductRequest).count() == 0:
        req = ProductRequest(date=today, comment='Заканчиваются напитки и шапки', created_by_user_id=manager.user_id if manager else admin.user_id)
        db.add(req)
        db.flush()
        for prod_name, qty, price in [('Сок яблочный 1л', 12, 70), ('Шапка для бани', 10, 200), ('Орешки солёные', 20, 90)]:
            db.add(ProductRequestItem(request_id=req.id, product_id=products[prod_name].id, quantity=qty, purchase_price=price, status='pending'))
        db.commit()
        print('12. Заявка на товар создана')

    # === 13. Акции ===
    if db.query(Promotion).count() == 0:
        promo1 = Promotion(
            name='Скидка 10% в будни', description='Скидка на бронирование в будние дни',
            is_active=True, promotion_type='standard', reward_mode='discount',
            discount_percent=10, applicable_weekdays=[0, 1, 2, 3], min_hours=2,
        )
        db.add(promo1)
        db.flush()
        db.add(BathPromotion(bath_id=bath_list[0].bath_id, promotion_id=promo1.id))
        db.add(BathPromotion(bath_id=bath_list[1].bath_id, promotion_id=promo1.id))

        promo2 = Promotion(
            name='День рождения — веник в подарок', description='За 7 дней до и после дня рождения',
            is_active=True, promotion_type='birthday', reward_mode='gift',
            birthday_window_days=7,
        )
        db.add(promo2)
        db.flush()
        db.add(PromotionGiftProduct(promotion_id=promo2.id, product_id=products['Веник дубовый'].id, quantity=1))

        promo3 = Promotion(
            name='3 часа — час в подарок', description='Бонусное время при долгой брони',
            is_active=True, promotion_type='standard', reward_mode='gift',
            min_hours=3, bonus_minutes=60,
        )
        db.add(promo3)
        db.commit()
        print('13. Акции созданы')

    # === 14. Ручные финансовые операции ===
    if db.query(ManualFinanceOperation).count() == 0:
        ops = [
            (today - timedelta(days=4), 'expense', 5000, 'Коммунальные', 'Оплата электричества', 'bank'),
            (today - timedelta(days=3), 'expense', 2000, 'Хоз. нужды', 'Дрова для бани', 'cash'),
            (today - timedelta(days=1), 'expense', 15000, 'Зарплата', 'Аванс сотруднику', 'cash'),
        ]
        for d, otype, amount, cat, comment, acc_kind in ops:
            acc = accounts.get(acc_kind) or accounts.get('cash')
            db.add(ManualFinanceOperation(
                date=d, operation_type=otype, amount=amount, category=cat,
                comment=comment, account_id=acc.id if acc else None,
                created_by_user_id=admin.user_id if admin else None,
            ))
        db.commit()
        print('14. Ручные операции созданы')

    print('\n=== ГОТОВО. База заполнена ===')

except Exception as e:
    db.rollback()
    print('ERROR:', type(e).__name__, str(e)[:1500])
    raise
finally:
    db.close()
