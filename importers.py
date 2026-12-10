"""Dependency-free CSV / XLSX reader and school-table validation."""
import csv
import datetime as dt
import io
import posixpath
import re
import unicodedata
import uuid
import zipfile
import xml.etree.ElementTree as ET

DAYS = ['Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi', 'Pazar']
ALIASES = {
    'gun': ['gun', 'day'], 'tarih': ['tarih', 'date'],
    'sinif': ['sinif', 'class', 'sube'],
    'ders': ['ders', 'dersno', 'derssaati', 'period'],
    'derslik': ['derslik', 'derslikno', 'oda', 'room', 'sinifno'],
    'ogretmen': ['ogretmen', 'ogretmenadi', 'teacher'],
    'ad': ['ad', 'adsoyad', 'ogretmen', 'ogretmenadi', 'isim', 'name'],
    'yer': ['yer', 'gorevyeri', 'nobetyeri', 'konum', 'location'],
}
NS = {'s': 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'}


def normalize(value):
    text = str(value).strip().lower().replace('ı', 'i')
    return re.sub('[^a-z0-9]', '', ''.join(c for c in unicodedata.normalize('NFD', text) if not unicodedata.combining(c)))


def normalize_words(value):
    text = str(value or '').strip().lower().replace('ı', 'i')
    ascii_text = ''.join(c for c in unicodedata.normalize('NFD', text) if not unicodedata.combining(c))
    return re.sub(r'[^a-z0-9]+', ' ', ascii_text).strip()


SHARED_ROOM_RE = re.compile(r'(?:^|\b)(?:atolye|atol|atl|isletme|staj|sporsalon|kutuphane|konferans|bahce|bos|tatil)')
SPLIT_DUTY_INITIAL = re.compile(r'(?<=[A-Za-zÇĞİÖŞÜçğıöşü]{2})\s+(?=[A-ZÇĞİÖŞÜ]\.\s*[A-ZÇĞİÖŞÜ])')
HOLIDAY_KEYWORDS = ('tatil', 'bayram', 'yilbasi', 'idari izin')


def is_shared_room(value):
    return bool(SHARED_ROOM_RE.search(normalize_words(value)))


def _cell_str(row, idx):
    if idx < 0 or idx >= len(row) or row[idx] is None:
        return ''
    return str(row[idx]).strip()


def _split_duty_names(cell):
    names = []
    for chunk in re.split(r'[\n;/]+', str(cell or '')):
        cleaned = re.sub(r'\s+', ' ', chunk).strip()
        if not cleaned:
            continue
        for part in SPLIT_DUTY_INITIAL.split(cleaned):
            item = part.strip(' ,;')
            if item:
                names.append(item)
    return names


def _is_duty_matrix_header(row):
    normed = [normalize(c) for c in row]
    t_col = next((i for i, h in enumerate(normed) if h in ALIASES['tarih']), -1)
    g_col = next((i for i, h in enumerate(normed) if h in ALIASES['gun']), -1)
    if t_col < 0 and g_col < 0:
        return None
    if any(h in ALIASES['ad'] for h in normed) and any(h in ALIASES['yer'] for h in normed):
        return None
    start_col = max(t_col, g_col) + 1
    non_empty = [i for i in range(start_col, len(row)) if _cell_str(row, i)]
    if len(non_empty) < 2:
        return None
    return t_col, g_col, start_col


def expand_duty_matrix(matrix):
    hdr_idx = -1
    hdr_info = None
    for i, row in enumerate(matrix[:12]):
        info = _is_duty_matrix_header(row)
        if info is not None:
            hdr_idx = i
            hdr_info = info
            break
    if hdr_info is None:
        return None

    def build_locations(hdr_row, start_col, span_cols):
        locs = {}
        prev = ''
        for c in range(start_col, span_cols):
            label = re.sub(r'\s+', ' ', _cell_str(hdr_row, c)).strip()
            if label:
                prev = label
            if prev:
                locs[c] = prev
        return locs

    t_col, g_col, start_col = hdr_info
    max_cols = max(len(r) for r in matrix[hdr_idx:])
    locations = build_locations(matrix[hdr_idx], start_col, max(len(matrix[hdr_idx]), max_cols))
    expanded = []
    seen = set()

    for row in matrix[hdr_idx + 1:]:
        new_hdr = _is_duty_matrix_header(row)
        if new_hdr is not None:
            t_col, g_col, start_col = new_hdr
            locations = build_locations(row, start_col, max(len(row), max_cols))
            continue
        raw_tarih = _cell_str(row, t_col)
        raw_gun = _cell_str(row, g_col)
        if not raw_tarih and not raw_gun:
            continue
        filled = []
        for col, loc_name in locations.items():
            val = re.sub(r'\s+', ' ', _cell_str(row, col)).strip()
            if val:
                filled.append((loc_name, val))
        if not filled:
            continue
        first_val = filled[0][1]
        words = normalize_words(first_val)
        if len(filled) == 1 and any(k in words for k in HOLIDAY_KEYWORDS) and not re.match(r'^[A-ZÇĞİÖŞÜ]\.', first_val):
            key = (raw_tarih or raw_gun, first_val, 'Resmi Tatil')
            if key not in seen:
                seen.add(key)
                expanded.append([raw_gun, raw_tarih, first_val, 'Resmi Tatil'])
            continue
        for loc_name, val in filled:
            for name in _split_duty_names(val):
                key = (raw_tarih or raw_gun, name, loc_name)
                if key not in seen:
                    seen.add(key)
                    expanded.append([raw_gun, raw_tarih, name, loc_name])

    if not expanded:
        return None
    return [['gun', 'tarih', 'ad', 'yer'], *expanded]


def _clean_grid_room(text, has_d_prefix):
    s = re.sub(r'\s+', ' ', str(text or '')).strip()
    s = re.sub(r'\bD\s*-\s*(\d+)', r'D-\1', s, flags=re.IGNORECASE)
    if has_d_prefix:
        m = re.fullmatch(r'D\s*-?\s*(\d+)', s, flags=re.IGNORECASE)
        if m:
            return f'D-{m.group(1)}'
        if re.fullmatch(r'\d+', s):
            return f'D-{s}'
    return s


def expand_classroom_grid(matrix):
    day_lookup = {normalize(d): d for d in DAYS}
    limit = min(len(matrix) - 1, 10)
    found = None
    for idx in range(limit):
        day_row, period_row = matrix[idx], matrix[idx + 1]
        day_cols = [i for i, c in enumerate(day_row) if normalize(c) in day_lookup]
        if len(day_cols) < 2:
            continue
        first_day_col = day_cols[0]
        cur_day = ''
        period_cols = []
        width = max(len(day_row), len(period_row))
        for col in range(first_day_col, width):
            d_raw = normalize(_cell_str(day_row, col))
            if d_raw in day_lookup:
                cur_day = day_lookup[d_raw]
            p_raw = _cell_str(period_row, col)
            if cur_day and re.fullmatch(r'\d{1,2}(\.0+)?', p_raw):
                p_num = int(float(p_raw))
                if 1 <= p_num <= 12:
                    period_cols.append((col, cur_day, p_num))
        if len(period_cols) >= 4:
            found = (idx, day_row, period_row, first_day_col, period_cols)
            break
    if found is None:
        return None

    idx, day_row, period_row, first_day_col, period_cols = found
    sinif_col = -1
    alan_col = -1
    for hdr in (day_row, period_row):
        for col in range(first_day_col):
            h = normalize(_cell_str(hdr, col))
            if sinif_col < 0 and h in ALIASES['sinif']:
                sinif_col = col
            elif alan_col < 0 and h in ('alan', 'bolum', 'dal', 'department', 'ogretmen', 'teacher'):
                alan_col = col
    if sinif_col < 0:
        sinif_col = first_day_col - 1
    if sinif_col < 0:
        return None
    if alan_col < 0 and sinif_col >= 1:
        alan_col = 0

    data_rows = matrix[idx + 2:]
    d_prefixed_count = 0
    for row in data_rows:
        if not _cell_str(row, sinif_col):
            continue
        for col, _, _ in period_cols:
            cell = _cell_str(row, col)
            if re.fullmatch(r'D\s*-?\s*\d+', cell, flags=re.IGNORECASE):
                d_prefixed_count += 1
    has_d_prefix = d_prefixed_count >= 3

    expanded = []
    cur_alan = ''
    for row in data_rows:
        if alan_col >= 0:
            alan_val = re.sub(r'\s+', ' ', _cell_str(row, alan_col)).strip()
            if alan_val:
                cur_alan = alan_val
        sinif = re.sub(r'\s+', ' ', _cell_str(row, sinif_col)).strip()
        if not sinif:
            continue
        cur_val = ''
        for col, day, period_num in period_cols:
            raw_cell = _cell_str(row, col)
            if raw_cell:
                cur_val = _clean_grid_room(raw_cell, has_d_prefix)
            if cur_val:
                expanded.append([day, '', sinif, str(period_num), cur_val, cur_alan])

    if not expanded:
        return None
    return [['gun', 'tarih', 'sinif', 'ders', 'derslik', 'ogretmen'], *expanded]


def read_xlsx(content):
    try:
        z = zipfile.ZipFile(io.BytesIO(content))
    except zipfile.BadZipFile as exc:
        raise ValueError('Geçerli bir Excel dosyası değil.') from exc
    with z:
        if sum(i.file_size for i in z.infolist()) > 40 * 1024 * 1024 or len(z.infolist()) > 2000:
            raise ValueError('Açılmış Excel dosyası 40 MB sınırını aşıyor.')
        def xml(path):
            try:
                return ET.fromstring(z.read(path))
            except (KeyError, ET.ParseError) as exc:
                raise ValueError('Excel çalışma sayfası okunamadı.') from exc
        shared = []
        if 'xl/sharedStrings.xml' in z.namelist():
            shared = [''.join(si.itertext()) for si in xml('xl/sharedStrings.xml').findall('s:si', NS)]
        book = xml('xl/workbook.xml')
        properties = book.find('s:workbookPr', NS)
        if properties is not None and properties.get('date1904') in ('1', 'true'):
            raise ValueError('Excel 1904 tarih sistemi desteklenmiyor. 1900 tarih sistemi veya CSV kullanın.')
        first = book.find('s:sheets/s:sheet', NS)
        if first is None:
            raise ValueError('Excel dosyasında çalışma sayfası yok.')
        rid = first.get('{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id')
        rel = next((r for r in xml('xl/_rels/workbook.xml.rels') if r.get('Id') == rid), None)
        if rel is None:
            raise ValueError('Excel sayfa ilişkisi bulunamadı.')
        target = rel.get('Target', '')
        path = posixpath.normpath(target.lstrip('/') if target.startswith('/') else 'xl/' + target)
        if not path.startswith('xl/'):
            raise ValueError('Geçersiz Excel sayfa yolu.')
        rows = []
        for row in xml(path).findall('.//s:sheetData/s:row', NS):
            if len(rows) > 10000:
                raise ValueError('En fazla 10.000 veri satırı yüklenebilir.')
            values = []
            next_col = 1
            for cell in row.findall('s:c', NS):
                ref = cell.get('r', '')
                letters = re.sub('[^A-Z]', '', ref.upper())
                if letters:
                    col = 0
                    for letter in letters:
                        col = col * 26 + ord(letter) - 64
                else:
                    col = next_col
                next_col = col + 1
                if col > 128 or col < 1:
                    raise ValueError('En fazla 128 sütun desteklenir.')
                while len(values) < col:
                    values.append('')
                value = cell.findtext('s:v', '', NS)
                if cell.get('t') == 'e':
                    raise ValueError('Excel hücresinde formül hatası var: ' + value)
                if cell.get('t') == 's':
                    try:
                        value = shared[int(value)]
                    except (ValueError, IndexError) as exc:
                        raise ValueError('Excel metin referansı geçersiz.') from exc
                elif cell.get('t') == 'inlineStr':
                    value = ''.join(t.text or '' for t in cell.findall('.//s:t', NS))
                elif cell.get('t') == 'd':
                    try:
                        value = dt.datetime.fromisoformat(value.replace('Z', '+00:00')).date().isoformat() if 'T' in value else dt.date.fromisoformat(value).isoformat()
                    except ValueError as exc:
                        raise ValueError('Excel tarih hücresi geçersiz.') from exc
                values[col - 1] = value
            if any(str(v).strip() for v in values):
                rows.append(values)
        return rows


def read_csv(content):
    try:
        text = content.decode('utf-8-sig')
    except UnicodeDecodeError:
        try:
            text = content.decode('cp1254')
        except UnicodeDecodeError as exc:
            raise ValueError('CSV dosyası metin olarak okunamadı. UTF-8 veya Türkçe Windows-1254 biçiminde kaydedin.') from exc
    sample_lines = [ln for ln in text.splitlines()[:10] if ln.strip()][:5]
    probe_line = max(sample_lines, key=lambda ln: max(ln.count(';'), ln.count(','), ln.count('\t')), default='')
    dialect = None
    try:
        sniffed = csv.Sniffer().sniff(text[:8192], delimiters=';,\t')
        if sniffed.delimiter in probe_line:
            dialect = sniffed
    except csv.Error:
        dialect = None
    try:
        if dialect is not None:
            reader = csv.reader(io.StringIO(text), dialect, strict=True)
        else:
            chosen = max((';', ',', '\t'), key=lambda d: probe_line.count(d))
            if probe_line.count(chosen) == 0:
                chosen = ','
            reader = csv.reader(io.StringIO(text), delimiter=chosen, strict=True)
        return [r for r in reader if any(s.strip() for s in r)]
    except csv.Error as exc:
        raise ValueError('CSV biçimi bozuk: ' + str(exc)) from exc


def validate_matrix(matrix, kind):
    if kind not in ('classrooms', 'duty'):
        raise ValueError('Geçersiz tablo türü.')
    if len(matrix) < 2:
        raise ValueError('Başlık ve en az bir veri satırı gerekli.')
    keys = ['gun', 'tarih', 'sinif', 'ders', 'derslik', 'ogretmen'] if kind == 'classrooms' else ['gun', 'tarih', 'ad', 'yer']
    required = ['sinif', 'ders', 'derslik'] if kind == 'classrooms' else ['ad', 'yer']
    row0_norm = [normalize(h) for h in matrix[0]]
    is_flat = all(any(h in ALIASES[k] for h in row0_norm) for k in required) and (
        any(h in ALIASES['gun'] for h in row0_norm) or any(h in ALIASES['tarih'] for h in row0_norm)
    )
    detected_format = 'table'
    if not is_flat:
        expanded = expand_duty_matrix(matrix) if kind == 'duty' else expand_classroom_grid(matrix)
        if expanded is not None:
            matrix = expanded
            detected_format = 'duty_matrix' if kind == 'duty' else 'classroom_grid'
    if len(matrix) > 10001:
        raise ValueError('En fazla 10.000 veri satırı yüklenebilir.')
    headers = [normalize(h) for h in matrix[0]]
    indices = {k: next((i for i, h in enumerate(headers) if h in ALIASES[k]), -1) for k in keys}
    missing = [k for k in required if indices[k] < 0]
    if missing:
        raise ValueError('Eksik sütun: ' + ', '.join(missing))
    if indices['gun'] < 0 and indices['tarih'] < 0:
        raise ValueError('gun veya tarih sütunu gerekli.')
    rows, errors, seen, rooms, source_lines = [], [], set(), set(), {}
    for index, cells in enumerate(matrix[1:], 2):
        if not any(str(c).strip() for c in cells):
            continue
        r = {k: str(cells[i]).strip() if 0 <= i < len(cells) and cells[i] is not None else '' for k, i in indices.items()}
        try:
            if any(not r[k] for k in required):
                raise ValueError('Zorunlu alanlar boş bırakılamaz.')
            if any(len(v) > 200 for v in r.values()):
                raise ValueError('Bir alan en fazla 200 karakter olabilir.')
            if r['tarih']:
                date = r['tarih']
                try:
                    if re.fullmatch(r'\d{5}(\.0+)?', date):
                        date = (dt.date(1899, 12, 30) + dt.timedelta(days=int(float(date)))).isoformat()
                    elif re.fullmatch(r'\d{1,2}[./]\d{1,2}[./]\d{4}', date):
                        d, m, y = re.split('[./]', date)
                        date = dt.date(int(y), int(m), int(d)).isoformat()
                    if not re.fullmatch(r'\d{4}-\d{2}-\d{2}', date):
                        raise ValueError('Tarih YYYY-AA-GG veya GG.AA.YYYY olmalı.')
                    r['tarih'] = dt.date.fromisoformat(date).isoformat()
                except ValueError as exc:
                    raise ValueError('Geçersiz tarih. YYYY-AA-GG veya GG.AA.YYYY biçiminde geçerli bir gün girin.') from exc
                r['gun'] = ''
            else:
                r['gun'] = next((d for d in DAYS if normalize(d) == normalize(r['gun'])), '')
                if not r['gun']:
                    raise ValueError('Geçerli bir gün adı gerekli.')
            if kind == 'classrooms':
                n = float(r['ders'])
                if not n.is_integer() or not 1 <= n <= 12:
                    raise ValueError('Ders 1–12 arasında tam sayı olmalı.')
                r['ders'] = int(n)
            key = (r['tarih'] or r['gun'], r['sinif'], r['ders']) if kind == 'classrooms' else (r['tarih'] or r['gun'], r['ad'], r['yer'])
            if key in seen:
                raise ValueError('Aynı kayıt birden fazla kez bulunuyor.')
            seen.add(key)
            if kind == 'classrooms' and not is_shared_room(r['derslik']):
                room = (r['tarih'] or r['gun'], r['ders'], r['derslik'])
                if room in rooms:
                    raise ValueError('Aynı derslik aynı saatte iki sınıfa atanmış.')
                rooms.add(room)
            rid = str(uuid.uuid4())
            rows.append({**r, 'id': rid})
            source_lines[rid] = index
        except (ValueError, OverflowError) as exc:
            errors.append({'row': index, 'message': str(exc) or 'Geçersiz veri.'})
    # Check effective daily plans so preview and validation both catch weekly-vs-dated room collisions.
    if kind == 'classrooms':
        for date in sorted({r['tarih'] for r in rows if r['tarih']}):
            day = DAYS[dt.date.fromisoformat(date).weekday()]
            dated = [r for r in rows if r['tarih'] == date]
            overrides = {(r['sinif'], r['ders']) for r in dated}
            effective = [r for r in rows if not r['tarih'] and r['gun'] == day and (r['sinif'], r['ders']) not in overrides] + dated
            occupied = set()
            for r in effective:
                if is_shared_room(r['derslik']):
                    continue
                room_key = (r['ders'], r['derslik'])
                if room_key in occupied:
                    errors.append({'row': source_lines[r['id']], 'message': f'{date}: aynı derslik aynı saatte iki sınıfa atanmış.'})
                occupied.add(room_key)
    return {'rows': rows, 'errors': errors, 'total': len(matrix) - 1, 'format': detected_format}


def import_table(content, filename, kind):
    if len(content) > 8 * 1024 * 1024:
        raise ValueError('Tablo dosyası en fazla 8 MB olabilir.')
    suffix = filename.lower().rsplit('.', 1)[-1]
    if suffix not in ('xlsx', 'csv'):
        raise ValueError('Yalnızca CSV ve XLSX dosyaları desteklenir.')
    return validate_matrix(read_xlsx(content) if suffix == 'xlsx' else read_csv(content), kind)


def validate_records(rows, kind):
    if not isinstance(rows, list) or len(rows) > 10000:
        raise ValueError('Tablo en fazla 10.000 kayıt içerebilir.')
    if not rows:
        return
    keys = ['gun', 'tarih', 'sinif', 'ders', 'derslik', 'ogretmen'] if kind == 'classrooms' else ['gun', 'tarih', 'ad', 'yer']
    if any(not isinstance(r, dict) for r in rows):
        raise ValueError('Tablo satırları nesne olmalı.')
    result = validate_matrix([keys] + [[r.get(k, '') for k in keys] for r in rows], kind)
    if result['errors']:
        e = result['errors'][0]
        raise ValueError(f"{kind}, satır {e['row']}: {e['message']}")
    # Check effective daily plans: date overrides must not collide with a
    # different class's weekly room booking on the same actual date.
    if kind == 'classrooms':
        for date in {r.get('tarih') for r in rows if r.get('tarih')}:
            day = DAYS[dt.date.fromisoformat(date).weekday()]
            dated = [r for r in rows if r.get('tarih') == date]
            overrides = {(r['sinif'], int(r['ders'])) for r in dated}
            effective = [r for r in rows if not r.get('tarih') and r.get('gun') == day and (r['sinif'], int(r['ders'])) not in overrides] + dated
            occupied = set()
            for r in effective:
                if is_shared_room(r['derslik']):
                    continue
                key = (int(r['ders']), str(r['derslik']))
                if key in occupied:
                    raise ValueError(f"{date}: aynı derslik aynı saatte iki sınıfa atanmış.")
                occupied.add(key)
