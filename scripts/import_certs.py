#!/usr/bin/env python3
"""Import the HSE "Employee_Certificates.xlsx" workbook into a private JSON file for the Maydan private build.

    python3 scripts/import_certs.py <Employee_Certificates.xlsx> private/certs.json

The output holds iqama numbers and must never be committed (private/ is git-ignored).
Sheets read: الاساس / الإعمار (training courses + TUV operator cards), NG (National Grid),
"C5, C6, A5 …" (SEC authorization / work-permit cards), "Mobile Phone Receving Form".
"""
import sys, re, json, datetime
import openpyxl

COURSE = {  # code → (Arabic label, group)
    'OHS': ('دورة السلامة OHS', 'safety'), 'DSR&SI': ('قواعد السلامة DSR&SI', 'safety'), 'HIRA': ('تقييم المخاطر HIRA', 'safety'),
    'SWPE': ('نظام تصاريح العمل SWPE', 'safety'), 'SWPM': ('نظام تصاريح العمل SWPM', 'safety'), 'COM': ('العامل المختص Competent', 'safety'),
    'HC': ('المواد الكيميائية الخطرة', 'safety'), 'LOTO': ('العزل والإقفال LOTO', 'safety'), 'BFF': ('إطفاء الحريق الأساسي', 'safety'),
    'NG': ('الشبكة الوطنية NG', 'tech'), 'OH': ('الخطوط الهوائية OH', 'tech'), 'METERS': ('العدادات', 'tech'),
    'CABLE 1KV': ('كابلات 1 ك.ف', 'tech'), 'CABLE 13.8KV': ('كابلات 13.8 ك.ف', 'tech'), 'CABLE 33KV': ('كابلات 33 ك.ف', 'tech'),
    'BHL-TUV': ('مشغل باكهو TUV', 'tuv'), 'CO-TUV': ('مشغل رافعة TUV', 'tuv'), 'BT-TUV': ('سلة هوائية/بوم TUV', 'tuv'), 'TR-TUV': ('ترنشر TUV', 'tuv'),
    'FL-TUV': ('رافعة شوكية TUV', 'tuv'), 'TRUCK-TUV': ('شاحنة TUV', 'tuv'), 'WT-TUV': ('وايت ماء TUV', 'tuv'), 'DT-TUV': ('قلاب TUV', 'tuv'),
    'RR-TUV': ('هراس TUV', 'tuv'), 'BOB-TUV': ('بوبكات TUV', 'tuv'), 'CM-TUV': ('خلاطة خرسانة TUV', 'tuv'), 'MO-TUV': ('رافعة أفراد TUV', 'tuv'),
    'AC-TUV': ('قاطعة أسفلت TUV', 'tuv'), 'FB-TUV': ('سطحة TUV', 'tuv'),
}
TOP = {  # row-1 section title → code (row-2 labels are inconsistent: three columns say "BT-TUV")
    'OHS': 'OHS', 'DSR&SI': 'DSR&SI', 'HIRA': 'HIRA', 'SWPE': 'SWPE', 'NG-SWPE': 'SWPE', 'SWPM': 'SWPM', 'COMPETENT WORKERS': 'COM',
    'HAZERDOUS CHEMICAL': 'HC', 'LOTO': 'LOTO', 'NATIONAL GRID': 'NG', 'OVERHEAD': 'OH', 'METERS': 'METERS', 'BASIC FIRE FIGHTING': 'BFF',
    'BACKHOE LOADER': 'BHL-TUV', 'CRANE OPERATOR': 'CO-TUV', 'BUCKET TRUCK': 'BT-TUV', 'BUCKET TRCUK': 'BT-TUV', 'TRENCHER': 'TR-TUV',
    'FORKLIFT': 'FL-TUV', 'FORK LIFT': 'FL-TUV', 'TRUCK': 'TRUCK-TUV', 'WATER TRUCK': 'WT-TUV', 'DUMP TRUCK': 'DT-TUV', 'ROAD ROLLER': 'RR-TUV',
    'BOBCAT OPERATOR': 'BOB-TUV', 'BOBCAT OPEATOR': 'BOB-TUV', 'CONCRETE MIXER': 'CM-TUV', 'CONCRETE MIXTURE': 'CM-TUV',
    'TRUCK MOUNTED MANLIFT OPERATOR': 'MO-TUV', 'TRUCK MOUNTED MAN LIFT OPERATOR': 'MO-TUV', 'BOOM TRUCK': 'BT-TUV',
    'ASPHALT CUTTER': 'AC-TUV', 'ASPHLAT CUTTER': 'AC-TUV', 'FLAT BED OPERATOR': 'FB-TUV', 'FLAT BED OPERTOR': 'FB-TUV',
}
CABLES = ['CABLE 1KV', 'CABLE 13.8KV', 'CABLE 33KV']
LINK = re.compile(r'https://drive\.google\.com/[^"\s]+')


def iq(v):
    if v is None: return ''
    s = str(v).strip()
    if re.fullmatch(r'\d+\.0', s): s = s[:-2]
    s = re.sub(r'\D', '', s)
    return s if 8 <= len(s) <= 12 else ''


def txt(v):
    return re.sub(r'\s+', ' ', str(v)).strip() if v not in (None, '') else ''


def day(v):
    if isinstance(v, datetime.datetime): v = v.date()
    if isinstance(v, datetime.date):
        return v.isoformat() if 2015 <= v.year <= 2045 else ''   # 1902-… are broken formula leftovers
    return ''


def link(cell):
    if cell.hyperlink is not None and cell.hyperlink.target: return cell.hyperlink.target
    m = LINK.search(str(cell.value or '')); return m.group(0) if m else ''


people = {}


def person(i, **kw):
    p = people.setdefault(i, {'iqama': i, 'certs': {}})
    for k, v in kw.items():
        if v and not p.get(k): p[k] = v
    return p


def add_cert(p, code, has, exp, src):
    has = txt(has).upper()
    if has not in ('YES', 'Y') and not exp: return
    cur = p['certs'].get(code)
    if cur and (cur['exp'] or '') >= (exp or ''): return
    p['certs'][code] = {'code': code, 'exp': exp, 'src': src}


def course_sheet(ws, company, cols):
    """cols: dict with keys emp, name, iqama, nat, job, sponsor (or None), link."""
    r1 = [c.value for c in ws[1]]
    blocks = []
    cable = 0
    for i, t in enumerate(r1):
        t = txt(t).upper()
        if t == 'CABLES':
            for k in range(3): blocks.append((i + 4 * k, CABLES[k]))
            continue
        if t in TOP: blocks.append((i, TOP[t]))
    n = 0
    for row in ws.iter_rows(min_row=3):
        i = iq(row[cols['iqama']].value)
        if not i: continue
        p = person(i, name=txt(row[cols['name']].value), empNo=txt(row[cols['emp']].value).replace('.0', ''), nat=txt(row[cols['nat']].value),
                   job=txt(row[cols['job']].value), company=company, sponsor=txt(row[cols['sponsor']].value) if cols.get('sponsor') is not None else '',
                   folder=link(row[cols['link']]))
        for start, code in blocks:
            if start + 1 < len(row): add_cert(p, code, row[start].value, day(row[start + 1].value), ws.title)
        n += 1
    return n


def auth_sheet(ws, company):
    h = [txt(c.value) for c in ws[1]]
    n = 0
    for row in ws.iter_rows(min_row=2):
        v = [c.value for c in row] + [None] * 20
        i = iq(v[0])
        if not i or not txt(v[5]): continue
        en = txt(v[h.index('اسم موظف المقاول EN')]) if 'اسم موظف المقاول EN' in h else ''
        cardi = h.index('بطاقة التفويض') if 'بطاقة التفويض' in h else None
        locki = h.index('رقم القفل') if 'رقم القفل' in h else None
        p = person(i, name=txt(v[3]), nat=txt(v[2]), company=company)
        p['auth'] = {'type': txt(v[5]), 'net': txt(v[6]), 'site': txt(v[1]),
                     'user': txt(v[7]) if h[7] == "User's" else '', 'cardBranch': txt(v[h.index("Card's")]) if "Card's" in h else '',
                     'level': txt(v[h.index("Card's") + 2]) if "Card's" in h else '', 'permits': txt(v[h.index('أنواع التصاريح')]) if 'أنواع التصاريح' in h else '',
                     'en': en, 'card': txt(v[cardi]).upper().startswith('Y') if cardi is not None else False,
                     'locks': txt(v[locki]).replace('.0', '') if locki is not None else ''}
        n += 1
    return n


def phone_sheet(ws):
    n = 0
    for row in ws.iter_rows(min_row=2):
        i = iq(row[1].value)
        if not i: continue
        p = person(i, name=txt(row[2].value))
        p['phoneForm'] = {'site': txt(row[3].value), 'link': link(row[4])}
        n += 1
    return n


def main(src, out):
    wb = openpyxl.load_workbook(src)
    stats = {}
    for ws in wb:
        t = ws.title.strip()
        if t == 'الاساس': stats[t] = course_sheet(ws, 'asas', dict(emp=1, name=2, iqama=3, nat=4, job=5, sponsor=6, link=7))
        elif t == 'الإعمار': stats[t] = course_sheet(ws, 'emaar', dict(emp=0, name=1, iqama=2, nat=3, job=4, link=5))
        elif t == 'NG': stats[t] = course_sheet(ws, 'asas', dict(emp=1, name=2, iqama=3, nat=4, job=5, sponsor=6, link=7))
        elif t.startswith('C5'): stats[t] = auth_sheet(ws, 'emaar' if 'الإعمار' in t else 'asas')
        elif t.lower().startswith('mobile'): stats[t] = phone_sheet(ws)
    rows = []
    for p in people.values():
        p['certs'] = sorted(p['certs'].values(), key=lambda c: c['code'])
        rows.append(p)
    rows.sort(key=lambda p: (p.get('company', ''), p.get('name', '')))
    data = {'v': 1, 'generated': datetime.date.today().isoformat(), 'labels': {k: v[0] for k, v in COURSE.items()},
            'groups': {k: v[1] for k, v in COURSE.items()}, 'people': rows}
    json.dump(data, open(out, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    print(json.dumps(stats, ensure_ascii=False), '→', len(rows), 'people,', sum(len(p['certs']) for p in rows), 'certificates,',
          sum(1 for p in rows if p.get('auth')), 'authorization cards,', sum(1 for p in rows if p.get('folder')), 'Drive folders')


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
