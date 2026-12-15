# -*- coding: utf-8 -*-
"""Часть 3: заявки с сайта, акции, пользователи, настройки, аудит, бани."""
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
s, d = req('POST', '/admin/login', data={'username': 'manager@banya.ru', 'password': 'manager123'}, form=True)
manager_token = d.get('access_token')

today = date.today()
tomorrow = today + timedelta(days=1)

# ============ ЗАЯВКИ С САЙТА ============
# публичное создание заявки (без токена!)
s, r = req('POST', '/bookings/', data={
    'bath_id': 1,
    'date': (today + timedelta(days=5)).isoformat(),
    'start_time': '15:00',
    'duration_hours': 2,
    'guests': 3,
    'name': 'Тестовая Заявка',
    'phone': '+79111111111',
})
booking_id = (r or {}).get('booking_id') or (r or {}).get('id')
log('Заявки', 'Публичное создание заявки', 'PASS' if s in (200, 201) and booking_id else 'FAIL', f'status {s}: {str(r)[:100]}')

# заявка в прошлом
s, r = req('POST', '/bookings/', data={
    'bath_id': 1, 'date': '2020-01-01', 'duration_hours': 2, 'guests': 2,
    'name': 'Прошлое', 'phone': '+79111111112',
})
log('Заявки', 'Заявка на прошлую дату', 'INFO', f'status {s} — {"принята" if s in (200,201) else "отклонена"}')

# заявка без телефона
s, r = req('POST', '/bookings/', data={
    'bath_id': 1, 'date': tomorrow.isoformat(), 'duration_hours': 2, 'guests': 2, 'name': 'БезТелефона',
})
log('Заявки', 'Заявка без телефона отклоняется', 'PASS' if s in (400, 422) else 'ISSUE', f'status {s}')

# список заявок
s, blist = req('GET', '/bookings/', token=admin_token)
b_items = blist if isinstance(blist, list) else blist.get('items', [])
log('Заявки', 'Список заявок', 'PASS' if s == 200 and len(b_items) > 0 else 'FAIL', f'{len(b_items)}')

# mark-read
if booking_id:
    s, r = req('PUT', f'/bookings/{booking_id}/mark-read', token=admin_token)
    log('Заявки', 'Отметка прочитано', 'PASS' if s == 200 else 'FAIL', f'status {s}')

    # link-reservation: создать бронь и связать
    start = datetime(tomorrow.year, tomorrow.month, tomorrow.day, 9, 0)
    end = datetime(tomorrow.year, tomorrow.month, tomorrow.day, 11, 0)
    s, res = req('POST', '/admin/reservations/', token=admin_token, data={
        'bath_id': 2,
        'start_datetime': start.isoformat(),
        'end_datetime': end.isoformat(),
        'client_name': 'Тестовая Заявка',
        'client_phone': '+79111111111',
        'guests': 3,
        'prepayment': 0,
    })
    rid = (res or {}).get('reservation_id')
    if rid:
        s, r = req('PUT', f'/bookings/{booking_id}/link-reservation', token=admin_token, data={'reservation_id': rid})
        log('Заявки', 'Привязка заявки к брони', 'PASS' if s == 200 else 'FAIL', f'status {s}: {str(r)[:100]}')
        # cleanup
        req('DELETE', f'/admin/reservations/{rid}', token=admin_token)

# доступность
s, r = req('GET', f'/bookings/availability?date={tomorrow.isoformat()}&bath_id=1', token=admin_token)
log('Заявки', 'Эндпоинт доступности', 'PASS' if s == 200 else 'FAIL', f'status {s}: {str(r)[:100]}')

# ============ АКЦИИ ============
s, promos = req('GET', '/promotions/', token=admin_token)
promo_list = promos if isinstance(promos, list) else promos.get('items', [])
log('Акции', 'Список акций', 'PASS' if s == 200 and len(promo_list) > 0 else 'FAIL', f'{len(promo_list)}')

if promo_list:
    pid = promo_list[0]['id']
    s, r = req('GET', f'/promotions/{pid}', token=admin_token)
    log('Акции', 'Детали акции', 'PASS' if s == 200 else 'FAIL', f'status {s}')

# активные акции (публичные для лендинга?)
s, r = req('GET', '/promotions/active')
log('Акции', 'Активные акции без токена', 'INFO', f'status {s}')

# ============ ПОЛЬЗОВАТЕЛИ ============
s, users = req('GET', '/admin/company/users/', token=admin_token)
user_list = users if isinstance(users, list) else users.get('items', [])
log('Пользователи', 'Список пользователей', 'PASS' if s == 200 and len(user_list) >= 2 else 'FAIL', f'{len(user_list)}')

# создание пользователя (роль обязательна для обычного сотрудника)
s, roles = req('GET', '/admin/company/role/', token=admin_token)
role_id = roles[0]['id'] if isinstance(roles, list) and roles else None
s, r = req('POST', '/admin/company/users/', token=admin_token, data={
    'email': 'testuser@banya.ru',
    'phone': '+79000000099',
    'full_name': 'Тест Юзер',
    'password': 'test12345',
    'is_admin': False,
    'role_id': role_id,
})
new_uid = (r or {}).get('user_id') or (r or {}).get('id')
log('Пользователи', 'Создание пользователя', 'PASS' if s in (200, 201) and new_uid else 'FAIL', f'status {s}: {str(r)[:120]}')

# дубликат email
s, r = req('POST', '/admin/company/users/', token=admin_token, data={
    'email': 'testuser@banya.ru',
    'phone': '+79000000098',
    'full_name': 'Дубликат',
    'password': 'test12345',
})
log('Пользователи', 'Дубликат email отклоняется', 'PASS' if s in (400, 409, 422) else 'ISSUE', f'status {s}')

# вход новым пользователем
s, r = req('POST', '/admin/login', data={'username': 'testuser@banya.ru', 'password': 'test12345'}, form=True)
log('Пользователи', 'Вход новым пользователем', 'PASS' if r.get('access_token') else 'FAIL', f'status {s}')

# удаление тестового пользователя
if new_uid:
    s, r = req('DELETE', f'/admin/company/users/{new_uid}', token=admin_token)
    log('Пользователи', 'Удаление пользователя', 'PASS' if s in (200, 204) else 'FAIL', f'status {s}')

# самоудаление админа
s, me = req('GET', '/admin/me', token=admin_token)
my_id = (me or {}).get('user_id')
if my_id:
    s, r = req('DELETE', f'/admin/company/users/{my_id}', token=admin_token)
    log('Пользователи', 'Самоудаление блокируется', 'PASS' if s in (400, 403, 409) else 'ISSUE', f'status {s} — {"блокируется" if s in (400,403,409) else "НЕТ ЗАЩИТЫ!"}')

# ============ НАСТРОЙКИ ============
s, settings = req('GET', '/admin/settings/', token=admin_token)
log('Настройки', 'Чтение настроек', 'PASS' if s == 200 else 'FAIL', str(settings)[:120])

s, r = req('PUT', '/admin/settings/', token=admin_token, data={
    'cleaning_time_minutes': 30,
    'booking_interval_minutes': 30,
})
log('Настройки', 'Обновление настроек', 'PASS' if s == 200 else 'FAIL', f'status {s}: {str(r)[:100]}')

# менеджер обновляет настройки?
s, r = req('PUT', '/admin/settings/', token=manager_token, data={
    'cleaning_time_minutes': 99,
})
log('Настройки', 'Менеджер меняет настройки', 'ISSUE' if s == 200 else 'PASS', f'status {s} — {"МОЖЕТ!" if s == 200 else "не может"}')

# организация
s, org = req('GET', '/admin/organization/', token=admin_token)
log('Настройки', 'Реквизиты организации', 'PASS' if s == 200 else 'FAIL', f'status {s}')

# ============ АУДИТ ============
s, logs = req('GET', '/audit/logs?limit=10', token=admin_token)
log_items = logs if isinstance(logs, list) else logs.get('items', [])
log('Аудит', 'Журнал аудита', 'PASS' if s == 200 else 'FAIL', f'{len(log_items)} записей')
if len(log_items) == 0:
    log('Аудит', 'Аудит пуст — записи не создаются?', 'ISSUE', 'за все тесты ни одной записи')

# ============ БАНИ ============
s, r = req('GET', '/baths/99999', token=admin_token)
log('Бани', 'Несуществующая баня — 404', 'PASS' if s == 404 else 'ISSUE', f'status {s}')

# ============ РАБОЧИЙ СТОЛ ============
s, ws = req('GET', '/dashboard/workspace', token=admin_token)
log('Рабочий стол', 'Эндпоинт workspace', 'PASS' if s == 200 else 'FAIL',
    f"броней: {len((ws or {}).get('today_reservations', []))}, задач: {len((ws or {}).get('tasks', []))}")

# ============ ПЕЧАТЬ БРОНИ ============
s, reslist = req('GET', '/admin/reservations/?limit=1', token=admin_token)
rlist = reslist if isinstance(reslist, list) else reslist.get('items', [])
if rlist:
    rid = rlist[0].get('reservation_id') or rlist[0].get('id')
    s, one = req('GET', f'/admin/reservations/{rid}', token=admin_token)
    log('Брони', 'Получение одной брони (для печати)', 'PASS' if s == 200 else 'FAIL', f'status {s}')

json.dump(results, open('test_results.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print('\nСохранено:', len(results), 'проверок')
