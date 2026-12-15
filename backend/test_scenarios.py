# -*- coding: utf-8 -*-
"""Комплексная проверка всех сценариев админ-панели через API.
Результаты пишутся в test_results.json для последующего отчёта."""
import json
import urllib.request
import urllib.error
from datetime import date, datetime, timedelta

BASE = 'http://127.0.0.1:8000/api'
results = []

def log(section, test, status, detail=''):
    results.append({'section': section, 'test': test, 'status': status, 'detail': detail})
    mark = {'PASS': '✓', 'FAIL': '✗', 'ISSUE': '!', 'INFO': 'i'}[status]
    print(f'{mark} [{section}] {test}: {detail[:150]}')

def req(method, path, token=None, data=None, form=False):
    url = BASE + path
    headers = {}
    body = None
    if token:
        headers['Authorization'] = f'Bearer {token}'
    if data is not None:
        if form:
            body = '&'.join(f'{k}={urllib.parse.quote(str(v))}' for k, v in data.items()).encode()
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

import urllib.parse

# === Авторизация ===
s, d = req('POST', '/admin/login', data={'username': 'admin@banya.ru', 'password': 'admin123'}, form=True)
admin_token = d.get('access_token')
log('Авторизация', 'Вход админа', 'PASS' if admin_token else 'FAIL', f'status {s}')

s, d = req('POST', '/admin/login', data={'username': 'manager@banya.ru', 'password': 'manager123'}, form=True)
manager_token = d.get('access_token')
log('Авторизация', 'Вход менеджера', 'PASS' if manager_token else 'FAIL', f'status {s}')

s, d = req('POST', '/admin/login', data={'username': 'admin@banya.ru', 'password': 'wrong'}, form=True)
log('Авторизация', 'Неверный пароль отклоняется', 'PASS' if s in (400, 401) else 'FAIL', f'status {s}')

s, d = req('GET', '/admin/me', token=admin_token)
log('Авторизация', 'GET /admin/me', 'PASS' if s == 200 else 'FAIL', f'{s}: {str(d)[:80]}')

# === Брони: базовые сценарии ===
today = date.today()
tomorrow = today + timedelta(days=1)
day_after = today + timedelta(days=40 + ((datetime.now().hour * 60 + datetime.now().minute) % 120))

# получить статусы
s, statuses = req('GET', '/admin/reservation-status/', token=admin_token)
status_map = {x['status_name']: x['id'] for x in statuses} if isinstance(statuses, list) else {}
log('Брони', 'Справочник статусов', 'PASS' if len(status_map) >= 3 else 'FAIL', str(status_map))

# вспомогательное: создать бронь
def create_reservation(token, bath_id, day, start_h, hours, name='Тест', phone='+79990000001',
                       guests=4, status_id=None, products=None, income_account_id=None):
    start = datetime(day.year, day.month, day.day, start_h, 0)
    end = datetime(day.year, day.month, day.day, start_h + hours, 0)
    payload = {
        'bath_id': bath_id,
        'start_datetime': start.isoformat(),
        'end_datetime': end.isoformat(),
        'client_name': name,
        'client_phone': phone,
        'guests': guests,
        'prepayment': 0,
    }
    if status_id:
        payload['status_id'] = status_id
    if products:
        payload['products'] = products
    if income_account_id:
        payload['income_account_id'] = income_account_id
    return req('POST', '/admin/reservations/', token=token, data=payload)

# бани
s, baths = req('GET', '/baths/', token=admin_token)
bath1 = baths[0]['bath_id'] if isinstance(baths, list) and baths else None
log('Брони', 'Список бань', 'PASS' if bath1 else 'FAIL', f'{len(baths) if isinstance(baths, list) else 0} бань')

# 1. Создание брони
s, r1 = req('POST', '/admin/reservations/', token=admin_token, data={
    'bath_id': bath1,
    'start_datetime': datetime(day_after.year, day_after.month, day_after.day, 10, 0).isoformat(),
    'end_datetime': datetime(day_after.year, day_after.month, day_after.day, 13, 0).isoformat(),
    'client_name': 'Тестовый Клиент',
    'client_phone': '+79990000001',
    'guests': 4,
    'prepayment': 0,
})
res1_id = r1.get('reservation_id') or r1.get('id')
log('Брони', 'Создание брони', 'PASS' if s in (200, 201) and res1_id else 'FAIL', f'status {s}: {str(r1)[:120]}')

# 2. Двойное бронирование (пересечение времени)
s, r2 = req('POST', '/admin/reservations/', token=admin_token, data={
    'bath_id': bath1,
    'start_datetime': datetime(day_after.year, day_after.month, day_after.day, 11, 0).isoformat(),
    'end_datetime': datetime(day_after.year, day_after.month, day_after.day, 14, 0).isoformat(),
    'client_name': 'Конфликтный Клиент',
    'client_phone': '+79990000002',
    'guests': 2,
    'prepayment': 0,
})
overlap_blocked = s in (400, 409, 422)
log('Брони', 'Пересечение времени блокируется', 'PASS' if overlap_blocked else 'ISSUE',
    f'status {s} — {"конфликт пойман" if overlap_blocked else "ДВОЙНОЕ БРОНИРОВАНИЕ ВОЗМОЖНО!"}')
res2_id = (r2 or {}).get('reservation_id')

# 3. Прошедшее время
s, r3 = req('POST', '/admin/reservations/', token=admin_token, data={
    'bath_id': bath1,
    'start_datetime': datetime(2020, 1, 1, 10, 0).isoformat(),
    'end_datetime': datetime(2020, 1, 1, 12, 0).isoformat(),
    'client_name': 'Прошлое',
    'client_phone': '+79990000003',
    'guests': 2,
    'prepayment': 0,
})
log('Брони', 'Бронь в прошлом', 'INFO' if s in (200, 201) else 'PASS', f'status {s} — {"разрешена" if s in (200,201) else "блокируется"}')
if isinstance(r3, dict) and r3.get('reservation_id'):
    req('DELETE', f'/admin/reservations/{r3["reservation_id"]}', token=admin_token)

# 4. end < start
s, r4 = req('POST', '/admin/reservations/', token=admin_token, data={
    'bath_id': bath1,
    'start_datetime': datetime(day_after.year, day_after.month, day_after.day, 15, 0).isoformat(),
    'end_datetime': datetime(day_after.year, day_after.month, day_after.day, 14, 0).isoformat(),
    'client_name': 'Инверсия',
    'client_phone': '+79990000004',
    'guests': 2,
    'prepayment': 0,
})
log('Брони', 'end_datetime < start_datetime', 'PASS' if s in (400, 422) else 'ISSUE', f'status {s} — {"блокируется" if s in (400,422) else "ПРОПУЩЕНА!"}')

# 5. несуществующая баня
s, r5 = req('POST', '/admin/reservations/', token=admin_token, data={
    'bath_id': 99999,
    'start_datetime': datetime(day_after.year, day_after.month, day_after.day, 16, 0).isoformat(),
    'end_datetime': datetime(day_after.year, day_after.month, day_after.day, 18, 0).isoformat(),
    'client_name': 'Нет бани',
    'client_phone': '+79990000005',
    'guests': 2,
    'prepayment': 0,
})
log('Брони', 'Несуществующая баня', 'PASS' if s in (400, 404, 422, 500) else 'ISSUE', f'status {s}')

# 6. Закрытие брони → финансы
if res1_id:
    # закрыть
    s, closed = req('PUT', f'/admin/reservations/{res1_id}', token=admin_token, data={
        'status_id': status_map.get('закрыт'),
    })
    log('Брони', 'Закрытие брони', 'PASS' if s == 200 else 'FAIL', f'status {s}: {str(closed)[:100]}')

    # проверить, что появилась реализация
    s, realiz = req('GET', '/admin/documents/realization/', token=admin_token)
    realiz_list = realiz if isinstance(realiz, list) else realiz.get('items', [])
    found = [x for x in realiz_list if x.get('reservation_id') == res1_id]
    log('Брони', 'Документ реализации после закрытия', 'PASS' if found else 'FAIL', f'найдено: {len(found)}')

    # 7. Повторное открытие закрытой брони (сторно)
    s, reopened = req('PUT', f'/admin/reservations/{res1_id}', token=admin_token, data={
        'status_id': status_map.get('в ожидании'),
    })
    log('Брони', 'Переоткрытие закрытой брони', 'PASS' if s == 200 else 'ISSUE', f'status {s}: {str(reopened)[:100]}')

    s, realiz2 = req('GET', '/admin/documents/realization/', token=admin_token)
    realiz_list2 = realiz2 if isinstance(realiz2, list) else realiz2.get('items', [])
    reversals = [x for x in realiz_list2 if x.get('reservation_id') == res1_id and (x.get('total_amount') or 0) < 0]
    log('Брони', 'Сторно при переоткрытии', 'PASS' if reversals else 'ISSUE', f'сторно-документов: {len(reversals)}')

    # убрать тестовую бронь
    req('DELETE', f'/admin/reservations/{res1_id}', token=admin_token)

# 8. Список броней с фильтрами
s, reslist = req('GET', '/admin/reservations/?limit=100', token=admin_token)
items = reslist if isinstance(reslist, list) else reslist.get('items', reslist.get('reservations', []))
log('Брони', 'Список броней', 'PASS' if s == 200 else 'FAIL', f'загружено: {len(items)}')

# 9. Диапазон дат
dfrom = today.isoformat()
dto = (today + timedelta(days=7)).isoformat()
s, rrange = req('GET', f'/admin/reservations/?date_from={dfrom}&date_to={dto}', token=admin_token)
log('Брони', 'Фильтр по диапазону дат', 'PASS' if s == 200 else 'FAIL', f'status {s}')

json.dump(results, open('test_results.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print('\nПромежуточно сохранено:', len(results), 'проверок')
