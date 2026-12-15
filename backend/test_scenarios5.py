# -*- coding: utf-8 -*-
"""Часть 5: догон пропущенных сценариев (с исправленным логином)."""
import json
import urllib.request
import urllib.error
import urllib.parse
from datetime import date, datetime, timedelta

BASE = 'http://127.0.0.1:8000/api'
results = json.load(open('test_results.json', encoding='utf-8'))

def log(section, test, status, detail=''):
    # убираем прошлые артефактные записи этих тестов
    results.append({'section': section, 'test': test, 'status': status, 'detail': detail})
    mark = {'PASS': '✓', 'FAIL': '✗', 'ISSUE': '!', 'INFO': 'i'}[status]
    print(f'{mark} [{section}] {test}: {detail[:170]}')

def req(method, path, token=None, data=None, form=False):
    url = BASE + path
    headers = {}
    body = None
    if token:
        headers['Authorization'] = f'Bearer {token}'
    if data is not None:
        if form:
            body = urllib.parse.urlencode(data).encode()
            headers['Content-Type'] = 'application/x-www-form-urlencoded'
        else:
            body = json.dumps(data).encode()
            headers['Content-Type'] = 'application/json'
    r = urllib.request.Request(url, data=body, headers=headers, method=method)
    try:
        with urllib.request.urlopen(r) as resp:
            return resp.status, json.loads(resp.read().decode() or 'null')
    except urllib.error.HTTPError as e:
        try:
            return e.code, json.loads(e.read().decode() or 'null')
        except Exception:
            return e.code, {}
    except Exception as e:
        return 0, {'error': str(e)}

s, d = req('POST', '/admin/login', data={'username': 'admin@banya.ru', 'password': 'admin123'}, form=True)
admin_token = d.get('access_token')
print('token ok:', bool(admin_token))

today = date.today()
far = today + timedelta(days=30)

s, prods = req('GET', '/admin/products/?limit=100', token=admin_token)
prod_list = prods if isinstance(prods, list) else prods.get('items', [])
water = next((p for p in prod_list if 'Вода' in p.get('name', '')), None)

# === Товары в брони ↔ склад ===
if water:
    s, w0 = req('GET', f'/admin/products/{water["id"]}', token=admin_token)
    qty0 = w0.get('total_quantity', 0)

    start = datetime(far.year, far.month, far.day, 10, 0)
    end = datetime(far.year, far.month, far.day, 12, 0)
    s, res = req('POST', '/admin/reservations/', token=admin_token, data={
        'bath_id': 1,
        'start_datetime': start.isoformat(),
        'end_datetime': end.isoformat(),
        'client_name': 'СкладТест',
        'client_phone': '+79998887766',
        'guests': 2,
        'prepayment': 0,
        'products': [{'product_id': water['id'], 'quantity': 5, 'price': 100}],
    })
    rid = (res or {}).get('reservation_id')
    log('Брони↔Склад', 'Бронь с товарами создана', 'PASS' if rid else 'FAIL', f'status {s}: {str(res)[:130]}')

    if rid:
        s, w1 = req('GET', f'/admin/products/{water["id"]}', token=admin_token)
        qty1 = w1.get('total_quantity', 0)
        log('Брони↔Склад', 'Товары списаны со склада при брони',
            'PASS' if qty1 == qty0 - 5 else 'ISSUE',
            f'было {qty0}, стало {qty1} (ожидалось {qty0 - 5})')

        # сверх остатка
        s, r = req('POST', '/admin/reservations/', token=admin_token, data={
            'bath_id': 1,
            'start_datetime': datetime(far.year, far.month, far.day, 14, 0).isoformat(),
            'end_datetime': datetime(far.year, far.month, far.day, 16, 0).isoformat(),
            'client_name': 'Сверхостаток',
            'client_phone': '+79998887767',
            'guests': 2,
            'prepayment': 0,
            'products': [{'product_id': water['id'], 'quantity': 99999, 'price': 100}],
        })
        blocked = s in (400, 422)
        log('Брони↔Склад', 'Бронь с товаром сверх остатка', 'PASS' if blocked else 'ISSUE',
            f'status {s} — {"блокируется" if blocked else "ПРИНЯТА — минус на складе!"}')
        if not blocked and isinstance(r, dict) and r.get('reservation_id'):
            req('DELETE', f'/admin/reservations/{r["reservation_id"]}', token=admin_token)

        # отмена — возврат
        s, statuses = req('GET', '/admin/reservation-status/', token=admin_token)
        st_map = {x['status_name']: x['id'] for x in statuses}
        s, r = req('PUT', f'/admin/reservations/{rid}', token=admin_token, data={'status_id': st_map.get('отменён')})
        s, w2 = req('GET', f'/admin/products/{water["id"]}', token=admin_token)
        qty2 = w2.get('total_quantity', 0)
        log('Брони↔Склад', 'При отмене брони товары возвращаются',
            'PASS' if qty2 == qty0 else 'ISSUE', f'стало {qty2}, ожидалось {qty0}')

        req('DELETE', f'/admin/reservations/{rid}', token=admin_token)

# === Акции ===
s, promos = req('GET', '/promotions/', token=admin_token)
promo_list = promos if isinstance(promos, list) else []
discount_promo = next((p for p in promo_list if p.get('discount_percent')), None)
if discount_promo:
    target = today + timedelta(days=12)
    start = datetime(target.year, target.month, target.day, 10, 0)
    end = datetime(target.year, target.month, target.day, 13, 0)
    s, res = req('POST', '/admin/reservations/', token=admin_token, data={
        'bath_id': 1,
        'start_datetime': start.isoformat(),
        'end_datetime': end.isoformat(),
        'client_name': 'АкцияТест',
        'client_phone': '+79998887768',
        'guests': 4,
        'prepayment': 0,
        'promotion_ids': [discount_promo['id']],
    })
    rid = (res or {}).get('reservation_id')
    cost = (res or {}).get('total_cost')
    log('Акции', 'Бронь с акцией (скидка 10%)', 'PASS' if rid else 'FAIL',
        f'стоимость {cost} (3ч × 2000 = 6000 без скидки, со скидкой 5400), status {s}')
    if rid:
        req('DELETE', f'/admin/reservations/{rid}', token=admin_token)

# === Настройки PUT с slash ===
s, r = req('PUT', '/admin/settings/', token=admin_token, data={
    'cleaning_time_minutes': 30,
    'booking_interval_minutes': 30,
})
log('Настройки', 'Обновление настроек', 'PASS' if s == 200 else 'FAIL', f'status {s}: {str(r)[:80]}')

# === Финансы: валидация сумм ===
s, accounts = req('GET', '/finance/accounts', token=admin_token)
acc_id = accounts[0]['id'] if isinstance(accounts, list) and accounts else None

for amount, label in [(-500, 'Отрицательная сумма'), (0, 'Нулевая сумма')]:
    s, r = req('POST', '/admin/finance/manual', token=admin_token, data={
        'operation_type': 'expense', 'amount': amount, 'category': 'Тест', 'account_id': acc_id,
    })
    rejected = s in (400, 422)
    log('Финансы', label, 'PASS' if rejected else 'ISSUE',
        f'status {s} — {"отклонена" if rejected else "ПРИНЯТА — мусор в данных!"}')
    if s in (200, 201) and isinstance(r, dict) and r.get('id'):
        req('DELETE', f'/admin/finance/manual/{r["id"]}', token=admin_token)

s, r = req('POST', '/admin/finance/manual', token=admin_token, data={
    'operation_type': 'sideways', 'amount': 100, 'category': 'Тест',
})
log('Финансы', 'Невалидный тип операции', 'PASS' if s in (400, 422) else 'ISSUE', f'status {s}')

# === Несуществующая касса ===
s, r = req('POST', '/admin/finance/manual', token=admin_token, data={
    'operation_type': 'expense', 'amount': 100, 'category': 'Тест', 'account_id': 99999,
})
log('Финансы', 'Операция на несуществующую кассу', 'PASS' if s in (400, 404, 422) else 'ISSUE', f'status {s} — {str(r)[:80]}')
if s in (200, 201) and isinstance(r, dict) and r.get('id'):
    req('DELETE', f'/admin/finance/manual/{r["id"]}', token=admin_token)

json.dump(results, open('test_results.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print('\nСохранено:', len(results), 'проверок')
