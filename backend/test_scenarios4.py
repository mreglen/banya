# -*- coding: utf-8 -*-
"""Часть 4: товары в брони ↔ склад, акции, настройки с slash, edge cases."""
import json
import urllib.request
import urllib.error
import urllib.parse
from datetime import date, datetime, timedelta

BASE = 'http://127.0.0.1:8000/api'
results = json.load(open('test_results.json', encoding='utf-8'))

def log(section, test, status, detail=''):
    results.append({'section': section, 'test': test, 'status': status, 'detail': detail})
    mark = {'PASS': '✓', 'FAIL': '✗', 'ISSUE': '!', 'INFO': 'i'}[status]
    print(f'{mark} [{section}] {test}: {detail[:170]}')

def req(method, path, token=None, data=None, form=False, follow=True):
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

today = date.today()
far = today + timedelta(days=30)

# запасной продукт
s, prods = req('GET', '/admin/products/?limit=100', token=admin_token)
prod_list = prods if isinstance(prods, list) else prods.get('items', [])
water = next((p for p in prod_list if 'Вода' in p.get('name', '')), None)

# === Товары в брони: списание со склада ===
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
    log('Брони↔Склад', 'Бронь с товарами создана', 'PASS' if rid else 'FAIL', f'status {s}: {str(res)[:120]}')

    if rid:
        s, w1 = req('GET', f'/admin/products/{water["id"]}', token=admin_token)
        qty1 = w1.get('total_quantity', 0)
        log('Брони↔Склад', 'Товары списаны со склада при брони',
            'PASS' if qty1 == qty0 - 5 else 'ISSUE',
            f'было {qty0}, стало {qty1} (ожидалось {qty0 - 5})')

        # товаров больше, чем на складе?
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
        oversell_blocked = s in (400, 422)
        log('Брони↔Склад', 'Бронь с товаром сверх остатка', 'PASS' if oversell_blocked else 'ISSUE',
            f'status {s} — {"блокируется" if oversell_blocked else "ПРИНЯТА — уходим в минус!"}')
        if not oversell_blocked and isinstance(r, dict) and r.get('reservation_id'):
            req('DELETE', f'/admin/reservations/{r["reservation_id"]}', token=admin_token)

        # отмена брони — товары возвращаются?
        s, statuses = req('GET', '/admin/reservation-status/', token=admin_token)
        st_map = {x['status_name']: x['id'] for x in statuses}
        s, r = req('PUT', f'/admin/reservations/{rid}', token=admin_token, data={'status_id': st_map.get('отменён')})
        s, w2 = req('GET', f'/admin/products/{water["id"]}', token=admin_token)
        qty2 = w2.get('total_quantity', 0)
        log('Брони↔Склад', 'При отмене брони товары возвращаются',
            'PASS' if qty2 == qty0 else 'ISSUE',
            f'стало {qty2}, ожидалось {qty0}')

        req('DELETE', f'/admin/reservations/{rid}', token=admin_token)

# === Акции: применение скидки ===
s, promos = req('GET', '/promotions/', token=admin_token)
promo_list = promos if isinstance(promos, list) else []
discount_promo = next((p for p in promo_list if p.get('discount_percent')), None)
if discount_promo:
    log('Акции', 'Акция со скидкой существует', 'INFO', f"{discount_promo['name']} -{discount_promo['discount_percent']}%")
    # будний день через 12 дней (среда 2026-12-16 — среда weekday=2)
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
    log('Акции', 'Бронь с акцией создана', 'PASS' if rid else 'FAIL', f'стоимость {cost}, status {s}: {str(res)[:100]}')
    if rid:
        req('DELETE', f'/admin/reservations/{rid}', token=admin_token)
else:
    log('Акции', 'Акция со скидкой существует', 'FAIL', 'не найдена')

# === Настройки с правильным slash ===
s, r = req('PUT', '/admin/settings/', token=admin_token, data={
    'cleaning_time_minutes': 30,
    'booking_interval_minutes': 30,
})
log('Настройки', 'Обновление настроек (slash)', 'PASS' if s == 200 else 'FAIL', f'status {s}: {str(r)[:80]}')

# === Роли: создание роли ===
s, perms = req('GET', '/admin/permissions/new/', token=admin_token)
perm_list = perms if isinstance(perms, list) else []
s, r = req('POST', '/admin/company/role/', token=admin_token, data={
    'name': 'Тестовая роль',
    'permission_ids': [p['id'] for p in perm_list[:3]],
})
role_id = (r or {}).get('id')
log('Роли', 'Создание роли', 'PASS' if s in (200, 201) and role_id else 'FAIL', f'status {s}: {str(r)[:100]}')
if role_id:
    s, r = req('DELETE', f'/admin/company/role/{role_id}', token=admin_token)
    log('Роли', 'Удаление роли', 'PASS' if s in (200, 204) else 'FAIL', f'status {s}')

# === Ручная операция: отрицательная/нулевая сумма ===
s, accounts = req('GET', '/finance/accounts', token=admin_token)
acc_id = accounts[0]['id'] if isinstance(accounts, list) and accounts else None
s, r = req('POST', '/admin/finance/manual', token=admin_token, data={
    'operation_type': 'expense', 'amount': -500, 'category': 'Тест',
    'account_id': acc_id,
})
log('Финансы', 'Отрицательная сумма операции', 'PASS' if s in (400, 422) else 'ISSUE', f'status {s} — {"отклонена" if s in (400,422) else "ПРИНЯТА!"}')
if s in (200, 201) and isinstance(r, dict) and r.get('id'):
    req('DELETE', f'/admin/finance/manual/{r["id"]}', token=admin_token)

s, r = req('POST', '/admin/finance/manual', token=admin_token, data={
    'operation_type': 'expense', 'amount': 0, 'category': 'Тест',
    'account_id': acc_id,
})
log('Финансы', 'Нулевая сумма операции', 'PASS' if s in (400, 422) else 'ISSUE', f'status {s} — {"отклонена" if s in (400,422) else "ПРИНЯТА!"}')
if s in (200, 201) and isinstance(r, dict) and r.get('id'):
    req('DELETE', f'/admin/finance/manual/{r["id"]}', token=admin_token)

# невалидный тип операции
s, r = req('POST', '/admin/finance/manual', token=admin_token, data={
    'operation_type': 'sideways', 'amount': 100, 'category': 'Тест',
})
log('Финансы', 'Невалидный тип операции', 'PASS' if s in (400, 422) else 'ISSUE', f'status {s}')

json.dump(results, open('test_results.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print('\nСохранено:', len(results), 'проверок')
