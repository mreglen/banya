# -*- coding: utf-8 -*-
"""Статический аудит: какие эндпоинты не требуют авторизации."""
import json
import re

routes = json.load(open('../backend_routes.json', encoding='utf-8'))

# собираем все router-файлы и проверяем наличие get_current_user/Depends в каждом endpoint
import os

# Для каждого роута из app.routes определим зависимости через runtime-интроспекцию — точнее
import sys
sys.path.insert(0, '.')
from dotenv import load_dotenv
load_dotenv()
from app.main import app

unprotected = []
protected = []

for route in app.routes:
    if not hasattr(route, 'endpoint') or not hasattr(route, 'methods'):
        continue
    path = getattr(route, 'path', '')
    if not path.startswith('/api'):
        continue
    # публичные по определению
    if any(x in path for x in ['/login', '/password-reset', '/bookings', '/organization']):
        if '/admin/' not in path and 'link-reservation' not in path and 'mark-read' not in path:
            continue
    deps = getattr(route, 'dependant', None)
    dep_names = []
    if deps:
        for d in deps.dependencies:
            dep_names.append(getattr(d.call, '__name__', str(d.call)))
    # также проверим вложенные зависимости
    def flatten(dep, acc):
        for sub in dep.dependencies:
            acc.append(getattr(sub.call, '__name__', str(sub.call)))
            flatten(sub, acc)
    if deps:
        flatten(deps, dep_names)
    has_auth = any('current_user' in n or 'auth' in n.lower() or 'admin_or_director' in n for n in dep_names)
    methods = ','.join(sorted(m for m in route.methods if m != 'HEAD'))
    if has_auth:
        protected.append(f'{methods} {path}')
    else:
        unprotected.append(f'{methods} {path}  deps:{dep_names}')

print('=== ЭНДПОИНТЫ БЕЗ АВТОРИЗАЦИИ ===')
for u in sorted(unprotected):
    print(u)
print()
print('=== ЗАЩИЩЁННЫЕ ===')
for p in sorted(protected)[:50]:
    print(p)
print(f'\nнезащищено: {len(unprotected)}, защищено: {len(protected)}')
