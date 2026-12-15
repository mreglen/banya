# -*- coding: utf-8 -*-
"""Сверка API-путей фронтенда с роутами backend."""
import json
import re
import os

routes = json.load(open('backend_routes.json'))
backend = {}
for r in routes:
    p = re.sub(r'\{[^}]+\}', '{P}', r['path']).rstrip('/')
    backend.setdefault(p, set()).add(r['method'])

url_re = re.compile(r"['\"`](/[a-zA-Z0-9/_$\{\}.:-]+)")
urls = {}

for root_dir in ['frontend/my-banya/src/redux', 'frontend/my-banya/src/utils']:
    for root, _, files in os.walk(root_dir):
        for fn in files:
            if not fn.endswith(('.js', '.jsx')):
                continue
            try:
                content = open(os.path.join(root, fn), encoding='utf-8').read()
            except Exception:
                continue
            for m in url_re.finditer(content):
                u = m.group(1)
                if ' ' in u or u.startswith('/img'):
                    continue
                norm = re.sub(r'\$\{[^}]+\}', '{P}', u)
                norm = norm.replace('{queryString}', '').rstrip('/')
                if norm and len(norm) > 1:
                    urls[norm] = u

print('=== API-вызовы frontend без backend-роута ===')
count = 0
for norm, raw in sorted(urls.items()):
    full = ('/api' + norm).rstrip('/')
    if full not in backend:
        count += 1
        print('%s   (raw: %s)' % (norm, raw[:70]))
print()
print('не найдено:', count, 'из', len(urls))

# Также проверим методы: соберём список уникальных backend путей для справки
print()
print('=== Все backend роуты (/api) ===')
for p in sorted(backend):
    if p.startswith('/api'):
        print(p, sorted(backend[p]))
