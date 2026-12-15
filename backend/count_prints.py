# -*- coding: utf-8 -*-
import os
import re

total = {}
# print с unicode-эмодзи: литеральные эмодзи или escape-последовательности \uXXXX
emoji_chars = '✅❌🟢🔴⚠️📋💰🟡🔵🟣🟠⬜⬛'
esc_pattern = re.compile(r'print\([^)]*\\u(2[0-9a-fA-F]{3}|0001f)')
lit_pattern = re.compile('print\\([^)]*[' + emoji_chars + ']')

for root, _, files in os.walk('app'):
    for fn in files:
        if not fn.endswith('.py'):
            continue
        p = os.path.join(root, fn)
        c = open(p, encoding='utf-8').read()
        hits = len(esc_pattern.findall(c)) + len(lit_pattern.findall(c))
        if hits:
            total[p] = hits

for p, n in sorted(total.items(), key=lambda x: -x[1]):
    print(n, p)
print('всего проблемных print:', sum(total.values()))
