# -*- coding: utf-8 -*-
"""Раунд 80 — перевод масштабов текстур на единую таблицу TEX_SCALE.

Скрипт заменяет последний числовой аргумент B.put(...) на
TEX_SCALE.<материал>. Ноль не трогаем (это «без масштабирования UV»).
Запуск: python3 dev/r80_scales.py [--check]
"""
import re, sys

FILES = ['src/world/buildings.js', 'src/world/barn.js', 'src/world/tavern.js',
         'src/world/homes.js', 'src/world/church.js', 'src/world/woodcutters.js',
         'src/world/props.js', 'src/world/blacksmith.js', 'src/world/farm.js',
         'src/game/village.js']

TABLE = {'plaster': 'plaster', 'plasterWarm': 'plaster', 'plasterGrey': 'plaster',
         'tavernWall': 'plaster', 'timber': 'timber', 'timberLight': 'timber',
         'timberH': 'timberH', 'plank': 'plank', 'stone': 'stone',
         'stoneDark': 'stone', 'thatch': 'thatch', 'tile': 'tile', 'tileSlate': 'tile'}

CALL = re.compile(r"B\.put\(\s*'([A-Za-z]+)'")
NUM = re.compile(r'^-?\d+(\.\d+)?$')


def split_args(text):
    out, depth, cur = [], 0, ''
    for ch in text:
        if ch in '([{':
            depth += 1
        elif ch in ')]}':
            depth -= 1
        if ch == ',' and depth == 0:
            out.append(cur); cur = ''; continue
        cur += ch
    out.append(cur)
    return out


def process(path, check_only=False):
    src = open(path, encoding='utf-8').read()
    changed, pos, result = 0, 0, []
    while True:
        m = CALL.search(src, pos)
        if not m:
            result.append(src[pos:]); break
        mat = m.group(1)
        i = src.index('(', m.start())
        depth, j = 0, i
        while j < len(src):
            if src[j] == '(':
                depth += 1
            elif src[j] == ')':
                depth -= 1
                if depth == 0:
                    break
            j += 1
        inner = src[i + 1:j]
        args = split_args(inner)
        new_inner = inner
        if mat in TABLE and len(args) >= 8:
            scale = args[7].strip()
            if NUM.match(scale) and float(scale) != 0:
                new_inner = ','.join(args[:7]) + (', TEX_SCALE.' + TABLE[mat]) + ',' + ','.join(args[8:])
                changed += 1
        result.append(src[pos:m.start()])
        result.append('B.put(' + new_inner + ')')
        pos = j + 1
    if changed and not check_only:
        open(path, 'w', encoding='utf-8').write(''.join(result))
    return changed


total = 0
for path in FILES:
    try:
        n = process(path, '--check' in sys.argv)
    except FileNotFoundError:
        continue
    total += n
    print('%-28s %3d' % (path, n))
print('всего замен:', total)
