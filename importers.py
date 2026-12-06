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
                if col > 64 or col < 1:
                    raise ValueError('En fazla 64 sütun desteklenir.')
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
    header_line = text.partition('\n')[0]
    dialect = None
    try:
        sniffed = csv.Sniffer().sniff(text[:8192], delimiters=';,\t')
        if sniffed.delimiter in header_line:
            dialect = sniffed
    except csv.Error:
        dialect = None
    try:
        if dialect is not None:
            reader = csv.reader(io.StringIO(text), dialect, strict=True)
        else:
            chosen = max((';', ',', '\t'), key=lambda d: header_line.count(d))
            if header_line.count(chosen) == 0:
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
    if len(matrix) > 10001:
        raise ValueError('En fazla 10.000 veri satırı yüklenebilir.')
    headers = [normalize(h) for h in matrix[0]]
    keys = ['gun', 'tarih', 'sinif', 'ders', 'derslik', 'ogretmen'] if kind == 'classrooms' else ['gun', 'tarih', 'ad', 'yer']
    indices = {k: next((i for i, h in enumerate(headers) if h in ALIASES[k]), -1) for k in keys}
    required = ['sinif', 'ders', 'derslik'] if kind == 'classrooms' else ['ad', 'yer']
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
            if kind == 'classrooms':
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
                room_key = (r['ders'], r['derslik'])
                if room_key in occupied:
                    errors.append({'row': source_lines[r['id']], 'message': f'{date}: aynı derslik aynı saatte iki sınıfa atanmış.'})
                occupied.add(room_key)
    return {'rows': rows, 'errors': errors, 'total': len(matrix) - 1}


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
                key = (int(r['ders']), str(r['derslik']))
                if key in occupied:
                    raise ValueError(f"{date}: aynı derslik aynı saatte iki sınıfa atanmış.")
                occupied.add(key)
