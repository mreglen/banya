# -*- coding: utf-8 -*-
"""Часть 2: склад, финансы, права доступа, прочие разделы."""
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
    print(f'{mark} [{section}] {test}: {detail[:160]}')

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

# ============ СКЛАД ============
# Товары
s, prods = req('GET', '/admin/products/?limit=100', token=admin_token)
prod_list = prods if isinstance(prods, list) else prods.get('items', prods.get('products', []))
log('Склад', 'Список товаров', 'PASS' if len(prod_list) > 0 else 'FAIL', f'{len(prod_list)} товаров')
water = next((p for p in prod_list if 'Вода' in p.get('name', '')), None)

# Остатки
s, stock = req('GET', '/admin/stock/products', token=admin_token)
stock_list = stock if isinstance(stock, list) else stock.get('items', stock.get('products', []))
log('Склад', 'Остатки склада', 'PASS' if s == 200 else 'FAIL', f'status {s}, позиций: {len(stock_list) if isinstance(stock_list, list) else "?"}')

# Поступление: создать через receive
if water:
    before_qty = water.get('total_quantity', 0)
    s, r = req('POST', '/admin/documents/entrance/receive', token=admin_token, data={
        'date': today.isoformat(),
        'responsible_name': 'Тестовый Админ',
        'comment': 'Тестовое поступление',
        'items': [{'product_id': water['id'], 'quantity': 10, 'purchase_price': 50}],
    })
    doc_id = (r or {}).get('id') or (r or {}).get('document_id')
    log('Склад', 'Создание поступления', 'PASS' if s in (200, 201) else 'FAIL', f'status {s}: {str(r)[:100]}')

    if doc_id:
        s, water_after = req('GET', f'/admin/products/{water["id"]}', token=admin_token)
        after_qty = (water_after or {}).get('total_quantity', 0)
        log('Склад', 'Остаток увеличился после поступления',
            'PASS' if after_qty == before_qty + 10 else 'FAIL',
            f'было {before_qty}, стало {after_qty}')

        # Сторно поступления
        s, storno = req('POST', f'/admin/documents/entrance/{doc_id}/storno', token=admin_token)
        log('Склад', 'Сторно поступления', 'PASS' if s in (200, 201) else 'FAIL', f'status {s}: {str(storno)[:100]}')

        s, water_after2 = req('GET', f'/admin/products/{water["id"]}', token=admin_token)
        qty2 = (water_after2 or {}).get('total_quantity', 0)
        log('Склад', 'Остаток вернулся после сторно', 'PASS' if qty2 == before_qty else 'FAIL', f'стало {qty2}, ожидалось {before_qty}')

        # Повторное сторно
        s, storno2 = req('POST', f'/admin/documents/entrance/{doc_id}/storno', token=admin_token)
        log('Склад', 'Повторное сторно блокируется', 'PASS' if s in (400, 409, 422) else 'ISSUE', f'status {s}')

# Списание: нельзя списать больше остатка
if water:
    s, cur = req('GET', f'/admin/products/{water["id"]}', token=admin_token)
    cur_qty = (cur or {}).get('total_quantity', 0)
    s, r = req('POST', '/admin/documents/writeoff/', token=admin_token, data={
        'date': today.isoformat(),
        'reason': 'damage',
        'comment': 'Тест пересписания',
        'items': [{'product_id': water['id'], 'quantity': cur_qty + 999}],
    })
    log('Склад', 'Списание сверх остатка блокируется', 'PASS' if s in (400, 422) else 'FAIL', f'status {s}: {str(r)[:100]}')

    # Корректное списание
    s, r = req('POST', '/admin/documents/writeoff/', token=admin_token, data={
        'date': today.isoformat(),
        'reason': 'damage',
        'comment': 'Тест списания',
        'items': [{'product_id': water['id'], 'quantity': 1}],
    })
    wo_id = (r or {}).get('id')
    log('Склад', 'Списание создано', 'PASS' if s in (200, 201) else 'FAIL', f'status {s}: {str(r)[:100]}')

    # Списание без причины / с невалидной причиной
    s, r = req('POST', '/admin/documents/writeoff/', token=admin_token, data={
        'date': today.isoformat(),
        'reason': 'несуществующая_причина',
        'items': [{'product_id': water['id'], 'quantity': 1}],
    })
    log('Склад', 'Невалидная причина списания', 'PASS' if s in (400, 422) else 'ISSUE', f'status {s} — {"отклонена" if s in (400,422) else "ПРИНЯТА"}')

    # Сторно списания
    if wo_id:
        s, r = req('POST', f'/admin/documents/writeoff/{wo_id}/storno', token=admin_token)
        log('Склад', 'Сторно списания', 'PASS' if s in (200, 201) else 'FAIL', f'status {s}')

# Заявки на товар
s, reqs = req('GET', '/admin/documents/product-requests/', token=admin_token)
req_list = reqs if isinstance(reqs, list) else reqs.get('items', [])
log('Склад', 'Список заявок на товар', 'PASS' if s == 200 else 'FAIL', f'{len(req_list)} заявок')

if req_list and water:
    pr = req_list[0]
    pending_ids = [i['id'] for i in pr.get('items', []) if i.get('status') == 'pending']
    if pending_ids:
        s, r = req('POST', f'/admin/documents/product-requests/{pr["id"]}/approve', token=admin_token, data={'item_ids': pending_ids})
        log('Склад', 'Одобрение заявки', 'PASS' if s == 200 else 'FAIL', f'status {s}: {str(r)[:100]}')
        # повторное одобрение тех же позиций должно отклоняться
        s, r = req('POST', f'/admin/documents/product-requests/{pr["id"]}/approve', token=admin_token, data={'item_ids': pending_ids})
        log('Склад', 'Повторное одобрение', 'PASS' if s in (400, 409, 422) else 'INFO', f'status {s}: {str(r)[:80]}')
    else:
        log('Склад', 'Одобрение заявки', 'INFO', 'нет pending-позиций для проверки')

# Движения товара (карточка)
if water:
    s, moves = req('GET', f'/admin/products/{water["id"]}/movements', token=admin_token)
    m_list = moves if isinstance(moves, list) else moves.get('items', moves.get('movements', []))
    log('Склад', 'История движений товара', 'PASS' if s == 200 and len(m_list) > 0 else 'FAIL', f'{len(m_list) if isinstance(m_list, list) else "?"} движений')

# ============ ФИНАНСЫ ============
s, summary = req('GET', '/finance/summary', token=admin_token)
log('Финансы', 'Сводка за месяц', 'PASS' if s == 200 else 'FAIL', str(summary))

s, ops = req('GET', '/finance/operations?limit=100', token=admin_token)
op_items = (ops or {}).get('items', [])
log('Финансы', 'Список операций', 'PASS' if s == 200 and len(op_items) > 0 else 'FAIL', f'{len(op_items)} операций')

# фильтры
s, ops_inc = req('GET', '/finance/operations?operation_type=income&limit=100', token=admin_token)
inc_items = (ops_inc or {}).get('items', [])
all_income = all(x.get('operation_type') == 'income' for x in inc_items)
log('Финансы', 'Фильтр «приход»', 'PASS' if all_income and len(inc_items) > 0 else 'FAIL', f'{len(inc_items)} приходов, все income: {all_income}')

s, ops_exp = req('GET', '/finance/operations?operation_type=expense&limit=100', token=admin_token)
exp_items = (ops_exp or {}).get('items', [])
all_exp = all(x.get('operation_type') == 'expense' for x in exp_items)
log('Финансы', 'Фильтр «расход»', 'PASS' if all_exp and len(exp_items) > 0 else 'FAIL', f'{len(exp_items)} расходов')

# кассы
s, accounts = req('GET', '/finance/accounts', token=admin_token)
acc_list = accounts if isinstance(accounts, list) else []
log('Финансы', 'Список касс', 'PASS' if len(acc_list) > 0 else 'FAIL', f'{len(acc_list)} касс')

s, balances = req('GET', '/finance/accounts/balances', token=admin_token)
bal_list = balances if isinstance(balances, list) else []
log('Финансы', 'Балансы касс', 'PASS' if len(bal_list) > 0 else 'FAIL', f'{len(bal_list)}')

# ручная операция
s, r = req('POST', '/admin/finance/manual', token=admin_token, data={
    'date': today.isoformat(),
    'operation_type': 'expense',
    'amount': 100,
    'category': 'Хоз. нужды',
    'comment': 'Тестовая операция — удалить',
    'account_id': acc_list[0]['id'] if acc_list else None,
})
manual_id = (r or {}).get('id')
log('Финансы', 'Создание ручной операции', 'PASS' if s in (200, 201) and manual_id else 'FAIL', f'status {s}: {str(r)[:100]}')

if manual_id:
    s, r = req('DELETE', f'/admin/finance/manual/{manual_id}', token=admin_token)
    log('Финансы', 'Удаление ручной операции', 'PASS' if s in (200, 204) else 'FAIL', f'status {s}')

# баланс должен сходиться: сумма income - expense по кассе
if acc_list:
    acc_id = acc_list[0]['id']
    s, ops_acc = req('GET', f'/finance/operations?account_id={acc_id}&period=all&limit=200', token=admin_token)
    acc_ops = (ops_acc or {}).get('items', [])
    calc = sum(x['amount'] if x['operation_type'] == 'income' else -x['amount'] for x in acc_ops)
    bal = next((b['balance'] for b in bal_list if b['id'] == acc_id), None)
    match = bal is not None and abs(calc - bal) < 0.01
    log('Финансы', 'Баланс кассы сходится с операциями', 'PASS' if match else 'ISSUE',
        f'баланс {bal}, по операциям {calc}')

# ============ ПРАВА ДОСТУПА ============
# менеджер не должен: аудит, роли, настройки, удалять брони?
checks_manager = [
    ('GET', '/audit/logs', 'аудит'),
    ('GET', '/admin/company/role/', 'роли'),
    ('GET', '/admin/settings/', 'настройки'),
    ('GET', '/admin/reservations/?limit=5', 'брони'),
    ('GET', '/finance/summary', 'финансы (есть finance:view)'),
    ('GET', '/admin/products/?limit=5', 'товары'),
]
for method, path, name in checks_manager:
    s, r = req(method, path, token=manager_token)
    log('Права', f'Менеджер → {name}', 'INFO', f'status {s}')

# админ: те же проверки
for method, path, name in [('GET', '/audit/logs', 'аудит'), ('GET', '/admin/settings/', 'настройки')]:
    s, r = req(method, path, token=admin_token)
    log('Права', f'Админ → {name}', 'PASS' if s == 200 else 'FAIL', f'status {s}')

# неавторизованный доступ
s, r = req('GET', '/admin/reservations/?limit=5')
log('Права', 'Без токена — отказ', 'PASS' if s in (401, 403) else 'FAIL', f'status {s}')

# менеджер удаляет бронь?
s, reslist = req('GET', '/admin/reservations/?limit=1', token=admin_token)
rlist = reslist if isinstance(reslist, list) else reslist.get('items', [])
if rlist:
    victim = rlist[0].get('reservation_id') or rlist[0].get('id')
    s, r = req('DELETE', f'/admin/reservations/{victim}', token=manager_token)
    log('Права', 'Менеджер удаляет бронь', 'INFO', f'status {s} — {"запрещено" if s in (401,403) else "РАЗРЕШЕНО (или нет проверки)"}')

json.dump(results, open('test_results.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print('\nСохранено:', len(results), 'проверок')
