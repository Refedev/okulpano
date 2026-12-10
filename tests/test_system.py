import base64
import copy
import csv
import http.client
import io
import json
import shutil
import subprocess
import tempfile
import threading
import unittest
import urllib.error
import zipfile
from pathlib import Path

from importers import import_table, read_csv, read_xlsx, validate_records
from server import ROOT, Server, load_env_file, media_type, parse_bool, parse_port, resolve_server_config, validate_state
from storage import Conflict, Store
from updater import Updater, parse_github_repo, validate_branch


def _xlsx_col(col):
    out = ''
    n = col + 1
    while n > 0:
        n, rem = divmod(n - 1, 26)
        out = chr(65 + rem) + out
    return out


def xlsx(rows):
    def cell(col, row, value):
        from xml.sax.saxutils import escape
        return f'<c r="{_xlsx_col(col)}{row}" t="inlineStr"><is><t>{escape(str(value))}</t></is></c>'
    data = io.BytesIO()
    with zipfile.ZipFile(data, 'w', zipfile.ZIP_DEFLATED) as z:
        z.writestr('xl/workbook.xml', '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Plan" sheetId="1" r:id="rId1"/></sheets></workbook>')
        z.writestr('xl/_rels/workbook.xml.rels', '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>')
        z.writestr('xl/worksheets/sheet1.xml', '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>' + ''.join(f'<row r="{i}">' + ''.join(cell(j, i, value) for j, value in enumerate(row)) + '</row>' for i, row in enumerate(rows, 1)) + '</sheetData></worksheet>')
    return data.getvalue()


class ImportTests(unittest.TestCase):
    def test_turkish_csv_and_quoted_separator(self):
        data = 'Gün;Sınıf;Ders;Derslik;Öğretmen\nSalı;9/A;1;13;"Ayşe; Yılmaz"\n'.encode('utf-8-sig')
        result = import_table(data, 'plan.csv', 'classrooms')
        self.assertFalse(result['errors'])
        self.assertEqual(result['rows'][0]['ogretmen'], 'Ayşe; Yılmaz')
        self.assertEqual(result['rows'][0]['gun'], 'Salı')

    def test_real_xlsx_first_sheet(self):
        result = import_table(xlsx([['tarih', 'sinif', 'ders', 'derslik'], ['03.11.2026', '9/A', 1, 13]]), 'plan.xlsx', 'classrooms')
        self.assertFalse(result['errors'])
        self.assertEqual(result['rows'][0]['tarih'], '2026-11-03')

    def test_excel_serial_date(self):
        result = import_table(xlsx([['tarih', 'ad', 'yer'], [46329, 'Ayşe', 'Bahçe']]), 'plan.xlsx', 'duty')
        self.assertFalse(result['errors'])
        self.assertRegex(result['rows'][0]['tarih'], r'^2026-\d\d-\d\d$')

    def test_room_collision_is_reported(self):
        data = b'gun;sinif;ders;derslik\nPazartesi;9/A;1;7\nPazartesi;9/B;1;7'
        result = import_table(data, 'x.csv', 'classrooms')
        self.assertEqual(result['errors'][0]['row'], 3)
        self.assertIn('iki', result['errors'][0]['message'])

    def test_dated_override_conflicts_with_other_weekly_class(self):
        rows = [{'gun': 'Salı', 'tarih': '', 'sinif': '9/A', 'ders': 1, 'derslik': '7'}, {'gun': 'Salı', 'tarih': '', 'sinif': '9/B', 'ders': 1, 'derslik': '13'}, {'gun': '', 'tarih': '2026-11-03', 'sinif': '9/A', 'ders': 1, 'derslik': '13'}]
        with self.assertRaisesRegex(ValueError, '2026-11-03'):
            validate_records(rows, 'classrooms')

    def test_valid_dated_override_replaces_own_weekly_row(self):
        rows = [{'gun': 'Salı', 'tarih': '', 'sinif': '9/A', 'ders': 1, 'derslik': '7'}, {'gun': '', 'tarih': '2026-11-03', 'sinif': '9/A', 'ders': 1, 'derslik': '13'}]
        validate_records(rows, 'classrooms')

    def test_invalid_date_and_period(self):
        result = import_table(b'tarih;sinif;ders;derslik\n2026-02-30;9/A;1;7\n2026-11-03;9/B;0;9', 'x.csv', 'classrooms')
        self.assertEqual(len(result['errors']), 2)

    def test_unsupported_extension(self):
        with self.assertRaises(ValueError):
            import_table(b'<script/>', 'x.svg', 'duty')

    def test_shipped_csv_and_namespaced_iso_date_xlsx_examples(self):
        for p in (ROOT / 'examples').iterdir():
            kind = 'classrooms' if p.name.startswith('derslik') else 'duty'
            result = import_table(p.read_bytes(), p.name, kind)
            self.assertFalse(result['errors'], p.name)
            self.assertEqual(len(result['rows']), 31 if kind == 'classrooms' else 15)
            validate_records(result['rows'], kind)

    def test_import_preview_catches_weekly_vs_dated_collision_and_clears_gun(self):
        csv_data = 'gun;tarih;sinif;ders;derslik\nSalı;;9/A;1;7\nSalı;;9/B;1;13\nSalı;2026-11-03;9/A;1;13\n'.encode('utf-8')
        result = import_table(csv_data, 'plan.csv', 'classrooms')
        self.assertEqual(len(result['errors']), 1)
        self.assertIn('2026-11-03', result['errors'][0]['message'])
        self.assertEqual(result['rows'][2]['gun'], '')

    def test_read_csv_does_not_mutate_excel_dialect_delimiter(self):
        before = csv.excel.delimiter
        rows = read_csv('ad;yer\nAyşe;Bahçe\n'.encode('utf-8'))
        self.assertEqual(rows, [['ad', 'yer'], ['Ayşe', 'Bahçe']])
        self.assertEqual(csv.excel.delimiter, before)

    def test_read_xlsx_without_cell_ref_uses_sequential_columns(self):
        data = io.BytesIO()
        with zipfile.ZipFile(data, 'w', zipfile.ZIP_DEFLATED) as z:
            z.writestr('xl/workbook.xml', '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Plan" sheetId="1" r:id="rId1"/></sheets></workbook>')
            z.writestr('xl/_rels/workbook.xml.rels', '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>')
            z.writestr(
                'xl/worksheets/sheet1.xml',
                '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>'
                '<row><c t="inlineStr"><is><t>gun</t></is></c><c t="inlineStr"><is><t>ad</t></is></c><c t="inlineStr"><is><t>yer</t></is></c></row>'
                '<row><c t="inlineStr"><is><t>Pazartesi</t></is></c><c t="inlineStr"><is><t>Ali</t></is></c><c t="inlineStr"><is><t>Kat 1</t></is></c></row>'
                '</sheetData></worksheet>',
            )
        result = import_table(data.getvalue(), 'noref.xlsx', 'duty')
        self.assertFalse(result['errors'])
        self.assertEqual(result['rows'][0]['ad'], 'Ali')
        self.assertEqual(result['rows'][0]['yer'], 'Kat 1')

    def test_semicolon_csv_with_title_row_without_delimiters(self):
        csv_bytes = 'OKUL NÖBET LİSTESİ\ntarih;gun;BAHÇE;KAT 1\n2026-12-09;ÇARŞAMBA;E.NURCAN;Ö.EROL\n'.encode('utf-8')
        result = import_table(csv_bytes, 'nobet.csv', 'duty')
        self.assertFalse(result['errors'])
        self.assertEqual(result['format'], 'duty_matrix')
        self.assertEqual(len(result['rows']), 2)

    def test_real_duty_matrix_csv_and_xlsx(self):
        raw_duty = (
            'KADRİ ŞAMAN MTSO MTAL 30 KASIM - 31 ARALIK 2026 TARİHLERİ NÖBET LİSTESİ,,,,,,,,,,,\n'
            'TARİH,GÜN , BAHÇE(DOĞU),ÖN BAHÇE,BAHÇE(BATI),,BODRUM KAT,ZEMİN KAT (DOĞU),ZEMİN KAT (BATI),1.KAT,2.KAT,NÖBETÇİ İDARECİ\n'
            '2026-11-30,PAZARTESİ,E.NURCAN ,S.KALKAN , C.B.KESKİN ,E.TURAN ,Y.DUYAROĞLU, F.ÜNSAL ,D.KURT M.BOLACALI,Y. CENGİZ , U.DELİKURT ,T.ALAKOÇ\n'
            '2026-12-01,SALI,İ.AYDIN ,E.YILMAZ,F.GÜMÜŞ AYDINOĞLU,V.AKTAŞ, B.ÖZTÜRK, R.B. BOLAT,Ö.C. AYDOĞDU , S. GÜLTEKİN A.Z.BÜYÜKTAŞ,İ.MERGAN R.BARUT,Ö.YÜCEL\n'
            'TARİH,GÜN , BAHÇE(DOĞU),ÖN BAHÇE-GİRİŞ,BAHÇE(BATI),,BODRUM KAT,ZEMİN KAT (DOĞU),ZEMİN KAT (BATI),1.KAT,2.KAT,NÖBETÇİ İDARECİ\n'
            '2026-12-21,PAZARTESİ, M.BOLACALI,Y. CENGİZ , U.DELİKURT ,E.NURCAN ,S.KALKAN , C.B.KESKİN ,D.KURT E.TURAN ,Y.DUYAROĞLU,  F.ÜNSAL ,T.ALAKOÇ\n'
            '2026-12-29,SALI,İ.MERGAN     Ö.C. AYDOĞDU ,  S. GÜLTEKİN , A.Z.BÜYÜKTAŞ ,R.BARUT,İ.AYDIN ,E.YILMAZ,F.GÜMÜŞ AYDINOĞLU,V.AKTAŞ B.ÖZTÜRK ,   İ.MERGAN      R.B. BOLAT  ,Ö.YÜCEL\n'
            '2027-01-01,CUMA,1 OCAK YILBAŞI TATİLİ,,,,,,,,,\n'
        )
        matrix = list(csv.reader(io.StringIO(raw_duty)))
        for name, data in [('nobet.csv', raw_duty.encode('utf-8')), ('nobet.xlsx', xlsx(matrix))]:
            res = import_table(data, name, 'duty')
            self.assertEqual(res['format'], 'duty_matrix')
            self.assertFalse(res['errors'], res['errors'])
            validate_records(res['rows'], 'duty')
            nov30 = [r for r in res['rows'] if r['tarih'] == '2026-11-30']
            # 11 teachers on 2026-11-30 (D.KURT and M.BOLACALI split from one cell; E.TURAN in merged BAHÇE(BATI))
            self.assertEqual(len(nov30), 11)
            self.assertTrue(any(r['ad'] == 'E.TURAN' and r['yer'] == 'BAHÇE(BATI)' for r in nov30))
            self.assertTrue(any(r['ad'] == 'D.KURT' and r['yer'] == 'ZEMİN KAT (BATI)' for r in nov30))
            self.assertTrue(any(r['ad'] == 'M.BOLACALI' and r['yer'] == 'ZEMİN KAT (BATI)' for r in nov30))
            self.assertTrue(any(r['ad'] == 'F.GÜMÜŞ AYDINOĞLU' for r in res['rows']))
            dec21 = [r for r in res['rows'] if r['tarih'] == '2026-12-21']
            self.assertTrue(any(r['ad'] == 'Y. CENGİZ' and r['yer'] == 'ÖN BAHÇE-GİRİŞ' for r in dec21))
            jan1 = [r for r in res['rows'] if r['tarih'] == '2027-01-01']
            self.assertEqual(len(jan1), 1)
            self.assertEqual(jan1[0]['yer'], 'Resmi Tatil')

    def test_real_classroom_grid_csv_xlsx_and_shared_room_collision(self):
        raw_grid = (
            'ALAN,SINIF,PAZARTESİ,,,,,,,,,,SALI,,,,,,,,,,ÇARŞAMBA,,,,,,,,,,PERŞEMBE,,,,,,,,,,CUMA,,,,,,,,,,,,,,\n'
            ',,1,2,3,4,5,6,7,8,9,10,1,2,3,4,5,6,7,8,9,10,1,2,3,4,5,6,7,8,9,10,1,2,3,4,5,6,7,8,9,10,1,2,3,4,5,6,7,8,9,10,,,,,\n'
            'BİLİŞİM,9-B,Atölye ,,,,,,,,,,D-17,,,,,,,,,,D-1 ,,,,,,,,,,Atölye,,,,D-1 ,,,,,,D-1,,,,,,,,,,,"15,16 BİYOM",17.18,BİLİŞİM,\n'
            ',10-B,D10,,,,,,,,,,D-10,,,,,,,,,,Atölye,,,,,,,,,,Atölye,,,,D-10,,,,,,D-11,,,,,,,,,,,"1,2,3,4",5,"6,7 GIDA",\n'
            ',12-B,D3,,,,,,,,,,D-3,,,,Atölye,,,,,,İŞLETMELERDE MESLEKİ EĞİTİM,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,\n'
            ',12-F,İŞLETMELERDE MESLEKİ EĞİTİM,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,D-10,,,,Atölye,,,,,,D-12,,,,,,,,,,,,,,\n'
            'BİYOMEDİKAL,AT9-A,Atölye-D17,,,,,D17,,,,,D-4,,,,,,,,,,D-18,,,,,Atölye-D15,,,,,D-17,,,,,,,,,,D-15,,,Atöl- D15,,,D-15,,,,,,,,\n'
            ',11-C,D-12,,,,,,Atölye,,,,D12,,,,,,,,,,D - 3  /  D - 12,,,,,,D-12,,,,D-2,,,Atöl.- D16,,,D-16,,,,Atölye - D17,,,,D-17,,,,,,,,,,\n'
            'GIDA,9-D,D-6,,,,,,,,,,D-7,,,,,Atölye-D7,,,,,D-7,,,,,,,,,,D-7,,,,,,,,,,Atölye - D7,,,,,,,,,,,,,,\n'
            'ELEKTRİK,12-E,D-1,,,,,,,,,,Atölye sınıfı,,,,Atölye,,,,,,İŞLETMELERDE MESLEKİ EĞİTİM,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,\n'
            ',,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,\n'
            ',,"D17 : 3,4,5",,,,,,,,,,"D3: 5,6,7,8,9,10",,,,,,,,,,,,,,,,,,,,,,,,,,,,,,"D2: 5,6",,,,,,,,,,,,,,\n'
        )
        matrix = list(csv.reader(io.StringIO(raw_grid)))
        for name, data in [('derslik.csv', raw_grid.encode('utf-8')), ('derslik.xlsx', xlsx(matrix))]:
            res = import_table(data, name, 'classrooms')
            self.assertEqual(res['format'], 'classroom_grid')
            self.assertFalse(res['errors'], res['errors'])
            # 8 classes * 5 days * 10 periods = 400 records; footer note rows ignored
            self.assertEqual(len(res['rows']), 400)
            validate_records(res['rows'], 'classrooms')
            # Vertical ALAN carry-down
            self.assertTrue(all(r['ogretmen'] == 'BİLİŞİM' for r in res['rows'] if r['sinif'] == '10-B'))
            self.assertTrue(all(r['ogretmen'] == 'BİYOMEDİKAL' for r in res['rows'] if r['sinif'] == '11-C'))
            # Horizontal multi-day merged İŞLETMELERDE MESLEKİ EĞİTİM on 12-B (Çarşamba..Cuma)
            b12_fri = [r for r in res['rows'] if r['sinif'] == '12-B' and r['gun'] == 'Cuma']
            self.assertEqual(len(b12_fri), 10)
            self.assertTrue(all(r['derslik'] == 'İŞLETMELERDE MESLEKİ EĞİTİM' for r in b12_fri))
            # D10 normalized to D-10
            self.assertEqual(next(r['derslik'] for r in res['rows'] if r['sinif'] == '10-B' and r['gun'] == 'Pazartesi' and r['ders'] == 1), 'D-10')

        # Exclusive numbered classroom double-booking MUST still be rejected
        bad_grid = (
            'ALAN,SINIF,PAZARTESİ,,,,,,,,,,SALI,,,,,,,,,,\n'
            ',,1,2,3,4,5,6,7,8,9,10,1,2,3,4,5,6,7,8,9,10\n'
            'GIDA,9-D,D-7,,,,,,,,,,D-7,,,,,,,,,,\n'
            ',10-D,D-7,,,,,,,,,,D-6,,,,,,,,,,\n'
        )
        bad_res = import_table(bad_grid.encode('utf-8'), 'cakisma.csv', 'classrooms')
        self.assertTrue(bad_res['errors'])
        self.assertIn('iki sınıfa', bad_res['errors'][0]['message'])


class SystemTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.store = Store(self.temp.name, ROOT / 'seed.json')
        self.server = Server(('127.0.0.1', 0), self.store)
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()
        self.cookie = ''
        self.csrf = ''

    def tearDown(self):
        self.server.shutdown()
        self.server.server_close()
        self.thread.join()
        self.temp.cleanup()

    def request(self, path, body=None, method=None, headers=None):
        conn = http.client.HTTPConnection('127.0.0.1', self.server.server_port, timeout=10)
        h = {'Cookie': self.cookie, 'X-CSRF-Token': self.csrf}
        if isinstance(body, dict):
            body = json.dumps(body).encode()
            h['Content-Type'] = 'application/json'
        h.update(headers or {})
        conn.request(method or ('POST' if body is not None else 'GET'), path, body, h)
        res = conn.getresponse()
        content, status, rh = res.read(), res.status, dict(res.getheaders())
        if 'Set-Cookie' in rh:
            self.cookie = rh['Set-Cookie'].split(';')[0]
        conn.close()
        data = json.loads(content) if 'application/json' in rh.get('Content-Type', '') else content
        if isinstance(data, dict) and data.get('csrf'):
            self.csrf = data['csrf']
        return status, data, rh

    def login(self):
        status, _, _ = self.request('/api/setup', {'password': 'example-test-password-123'})
        self.assertEqual(status, 200)

    def test_auth_draft_and_publish_are_separate(self):
        self.assertEqual(self.request('/api/admin/state')[0], 401)
        self.login()
        _, r, _ = self.request('/api/admin/state')
        r['state']['settings']['school'] = 'Test Okulu'
        status, saved, _ = self.request('/api/draft', r)
        self.assertEqual(status, 200)
        self.assertNotEqual(self.request('/api/board')[1]['state']['settings']['school'], 'Test Okulu')
        self.assertEqual(self.request('/api/publish', {'revision': saved['revision']})[0], 200)
        self.assertEqual(self.request('/api/board')[1]['state']['settings']['school'], 'Test Okulu')

    def test_csrf_origin_and_stale_revision(self):
        self.login()
        _, data, _ = self.request('/api/admin/state')
        self.assertEqual(self.request('/api/draft', data, headers={'X-CSRF-Token': 'wrong'})[0], 403)
        self.assertEqual(self.request('/api/draft', data, headers={'Origin': 'https://other.example'})[0], 403)
        self.assertEqual(self.request('/api/draft', data)[0], 200)
        self.assertEqual(self.request('/api/draft', data)[0], 409)

    def test_password_change_invalidates_old_sessions(self):
        self.login()
        old_cookie, old_csrf = self.cookie, self.csrf
        self.assertEqual(self.request('/api/password', {'current': 'example-test-password-123', 'password': 'changed-test-password-456'})[0], 200)
        self.cookie, self.csrf = old_cookie, old_csrf
        self.assertEqual(self.request('/api/admin/state')[0], 401)

    def test_media_signature_range_and_path_traversal(self):
        self.login()
        png = base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l9sAAAAASUVORK5CYII=')
        status, media, _ = self.request('/api/media', png, headers={'Content-Type': 'image/png', 'X-File-Name': 'a.png'})
        self.assertEqual(status, 200)
        status, content, h = self.request(media['url'], headers={'Range': 'bytes=0-7'})
        self.assertEqual(status, 206)
        self.assertEqual(content, png[:8])
        self.assertEqual(h['Content-Range'], f'bytes 0-7/{len(png)}')
        self.assertEqual(self.request('/api/media', b'<script>alert(1)</script>', headers={'Content-Type': 'image/png'})[0], 400)
        self.assertEqual(self.request('/%2e%2e/server.py')[0], 404)

    def test_save_rejects_widget_overlap_and_script_urls(self):
        state = self.store.state()['state']
        validate_state(state)
        state['widgets'][1]['x'] = 0
        with self.assertRaisesRegex(ValueError, 'çakışamaz'):
            validate_state(state)
        state = self.store.state()['state']
        state['settings']['logo'] = 'javascript:alert(1)'
        with self.assertRaises(ValueError):
            validate_state(state)

    def test_http_import_is_preview_only(self):
        self.login()
        before = self.store.state()
        content = (ROOT / 'examples' / 'derslik-ornek.xlsx').read_bytes()
        status, result, _ = self.request('/api/import?kind=classrooms', content, headers={'Content-Type': 'application/octet-stream', 'X-File-Name': 'plan.xlsx'})
        self.assertEqual(status, 200)
        self.assertEqual(len(result['rows']), 31)
        self.assertFalse(result['errors'])
        self.assertEqual(self.store.state(), before)

    def test_restart_retains_draft_and_revision(self):
        state = self.store.state()['state']
        state['settings']['school'] = 'Kalıcı Test'
        self.store.save(state, 0)
        other = Store(self.temp.name, ROOT / 'seed.json')
        self.assertEqual(other.state()['state']['settings']['school'], 'Kalıcı Test')
        self.assertEqual(other.state()['revision'], 1)
        with self.assertRaises(Conflict):
            other.save(state, 0)

    def test_full_wizard_setup_and_board_configured_status(self):
        status_code, status_data, _ = self.request('/api/status')
        self.assertEqual(status_code, 200)
        self.assertFalse(status_data['configured'])
        self.assertTrue(status_data['can_setup'])

        board_code, board_before, _ = self.request('/api/board')
        self.assertEqual(board_code, 200)
        self.assertFalse(board_before['configured'])

        for route in ('/setup', '/display/'):
            code, html, _ = self.request(route)
            self.assertEqual(code, 200)
            self.assertIn(b'OkulPano', html)

        payload = {
            'password': 'okul12',
            'settings': {
                'school': '  Atatürk Anadolu Lisesi  ',
                'subtitle': 'Yenişehir / Mersin',
                'ticker': 'Hoş geldiniz',
                'ratio': '4:3',
                'theme': 'dark',
                'accent': '#1f5f8b',
                'periods': [['08:30', '09:10'], ['09:20', '10:00']],
            },
            'layout': 'schedule',
            'dataMode': 'clean',
            'classrooms': [{'gun': 'Pazartesi', 'tarih': '', 'sinif': '10/A', 'ders': 1, 'derslik': '101', 'ogretmen': 'Ali Can'}],
            'duty': [{'gun': 'Pazartesi', 'tarih': '', 'ad': 'Veli Kaya', 'yer': 'Bahçe'}],
            'announcement': {'title': 'Açılış', 'text': 'Yeni dönem başladı.', 'tag': 'DUYURU', 'date': '', 'end': ''},
            'publish': True,
        }
        code, res, _ = self.request('/api/setup', payload)
        self.assertEqual(code, 200)
        self.assertTrue(res['ok'])

        code, board_after, _ = self.request('/api/board')
        self.assertEqual(code, 200)
        self.assertTrue(board_after['configured'])
        s = board_after['state']
        self.assertEqual(s['settings']['school'], 'Atatürk Anadolu Lisesi')
        self.assertEqual(s['settings']['subtitle'], 'Yenişehir / Mersin')
        self.assertEqual(s['settings']['ratio'], '4:3')
        self.assertEqual(s['settings']['theme'], 'dark')
        self.assertEqual(s['settings']['accent'], '#1f5f8b')
        self.assertEqual(len(s['classrooms']), 1)
        self.assertEqual(len(s['duty']), 1)
        self.assertEqual(s['announcements'][0]['title'], 'Açılış')

        _, status_after, _ = self.request('/api/status')
        self.assertEqual(status_after['accent'], '#1f5f8b')

        # Second setup attempt must return 409 Conflict
        code, _, _ = self.request('/api/setup', {'password': 'another12'})
        self.assertEqual(code, 409)

    def test_invalid_wizard_setup_rolls_back_atomically(self):
        bad_payload = {
            'password': 'okul12',
            'settings': {
                'school': '   ',
                'subtitle': '',
                'ticker': '',
                'ratio': '16:9',
                'theme': 'light',
                'accent': '#247b64',
                'periods': [['08:30', '09:10']],
            },
            'layout': 'classic',
            'dataMode': 'clean',
        }
        code, _, _ = self.request('/api/setup', bad_payload)
        self.assertEqual(code, 400)
        self.assertFalse(self.store.configured())

        # Valid retry succeeds
        code, _, _ = self.request('/api/setup', {'password': 'okul12'})
        self.assertEqual(code, 200)
        self.assertTrue(self.store.configured())

    def test_setup_import_preview_only_before_setup_and_blocked_after(self):
        content = (ROOT / 'examples' / 'nobet-ornek.csv').read_bytes()
        code, preview, _ = self.request('/api/setup/import?kind=duty', content, headers={'Content-Type': 'application/octet-stream', 'X-File-Name': 'nobet.csv'})
        self.assertEqual(code, 200)
        self.assertEqual(len(preview['rows']), 15)
        self.assertFalse(self.store.configured())

        self.login()
        code, _, _ = self.request('/api/setup/import?kind=duty', content, headers={'Content-Type': 'application/octet-stream', 'X-File-Name': 'nobet.csv'})
        self.assertEqual(code, 409)

    def test_reset_setup_clears_password_and_optionally_resets_data(self):
        self.login()
        _, data, _ = self.request('/api/admin/state')
        data['state']['settings']['school'] = 'Özel Deneme'
        self.request('/api/draft', data)
        self.store.reset_setup(reset_data=False)
        self.assertFalse(self.store.configured())
        self.assertEqual(self.request('/api/admin/state')[0], 401)
        self.assertEqual(self.store.state()['state']['settings']['school'], 'Özel Deneme')

        self.store.reset_setup(reset_data=True, seed_path=ROOT / 'seed.json')
        self.assertEqual(self.store.state()['revision'], 0)

    def test_validation_rejects_bad_dates_duplicate_announcements_heic_and_missing_logo(self):
        state = copy.deepcopy(self.store.state()['state'])
        state['announcements'][0]['date'] = '20261103'
        with self.assertRaises(ValueError):
            validate_state(state)

        state = copy.deepcopy(self.store.state()['state'])
        state['announcements'][1]['id'] = state['announcements'][0]['id']
        with self.assertRaisesRegex(ValueError, 'benzersiz'):
            validate_state(state)

        state = copy.deepcopy(self.store.state()['state'])
        state['widgets'][3]['target'] = '2027-04-23 09:00'
        with self.assertRaises(ValueError):
            validate_state(state)

        with self.assertRaises(ValueError):
            media_type(b'\x00\x00\x00\x18ftypheic\x00\x00\x00\x00')

        self.login()
        _, r, _ = self.request('/api/admin/state')
        r['state']['settings']['logo'] = '/media/00000000-0000-0000-0000-000000000000.png'
        status, saved, _ = self.request('/api/draft', r)
        self.assertEqual(status, 200)
        pub_code, pub_err, _ = self.request('/api/publish', {'revision': saved['revision']})
        self.assertEqual(pub_code, 400)
        self.assertIn('logo', pub_err['error'].lower())

    def test_validate_state_accepts_new_and_legacy_widget_types(self):
        base = self.store.state()['state']
        for wtype in ('next_classrooms', 'free_rooms', 'school_summary', 'bells', 'list', 'scoreboard', 'word', 'rules', 'welcome', 'book', 'events'):
            s = copy.deepcopy(base)
            s['pages'] = [{'id': 'main', 'title': 'Test'}]
            w = copy.deepcopy(base['widgets'][0])
            w['id'] = f'test-{wtype}'
            w['type'] = wtype
            w['page'] = 'main'
            w['x'], w['y'], w['w'], w['h'] = 0, 0, 4, 4
            s['widgets'] = [w]
            validate_state(s)

    def test_validate_state_checks_widget_scroll_mode(self):
        base = self.store.state()['state']
        for mode in ('page', 'smooth'):
            s = copy.deepcopy(base)
            s['widgets'][0]['scroll'] = mode
            validate_state(s)

        s = copy.deepcopy(base)
        s['widgets'][0]['scroll'] = 'bounce'
        with self.assertRaisesRegex(ValueError, 'kaydırma'):
            validate_state(s)

    def test_update_endpoints_require_auth_csrf_and_explicit_confirm(self):
        code, _, _ = self.request('/api/update/status')
        self.assertEqual(code, 401)

        with tempfile.TemporaryDirectory() as app_tmp:
            app_root = Path(app_tmp)
            (app_root / 'dist').mkdir()
            (app_root / 'server.py').write_text('# old server\n', encoding='utf-8')
            (app_root / 'storage.py').write_text('# old storage\n', encoding='utf-8')
            (app_root / 'importers.py').write_text('# old importers\n', encoding='utf-8')
            (app_root / 'updater.py').write_text('# old updater\n', encoding='utf-8')
            (app_root / 'dist' / 'index.html').write_text('<!doctype html>', encoding='utf-8')
            (app_root / 'dist' / 'app.js').write_text('console.log(1);', encoding='utf-8')
            (app_root / 'package.json').write_text('{"version":"1.0.0"}', encoding='utf-8')

            sha_new = 'a' * 40
            archive = _make_release_zip('Refedev-okulpano-' + sha_new[:7], {
                'server.py': '# new server\n',
                'storage.py': '# new storage\n',
                'importers.py': '# new importers\n',
                'updater.py': '# new updater\n',
                'dist/index.html': '<!doctype html>',
                'dist/app.js': 'console.log(2);',
                'package.json': '{"version":"1.1.0"}',
            })

            def fake_opener(req, timeout=10):
                url = req.full_url
                if url.endswith('/commits/main'):
                    return _FakeHTTPResponse({'sha': sha_new, 'commit': {'message': 'Yeni sürüm 1.1', 'committer': {'date': '2026-12-07T18:00:00Z'}, 'author': {'name': 'Tester'}}, 'html_url': f'https://github.com/Refedev/okulpano/commit/{sha_new}'}, {'ETag': '"v1"'})
                if url.startswith('https://codeload.github.com/'):
                    return _FakeHTTPResponse(archive)
                raise AssertionError(f'Beklenmeyen URL: {url}')

            self.server.updater = Updater(app_root, self.store, opener=fake_opener)
            restarted = []
            self.server.request_restart = lambda delay=0.4: restarted.append(True)

            self.login()
            code, st, _ = self.request('/api/update/status')
            self.assertEqual(code, 200)
            self.assertEqual(st['bootId'], self.server.boot_id)

            code, chk, _ = self.request('/api/update/check', {})
            self.assertEqual(code, 200)
            self.assertTrue(chk['updateAvailable'])
            self.assertEqual(chk['remoteShort'], sha_new[:7])

            code, bad_cfg, _ = self.request('/api/update/config', {'repo': 'https://evil.com/a/b', 'branch': 'main'})
            self.assertEqual(code, 400)
            self.assertIn('GitHub', bad_cfg['error'])

            code, cfg_ok, _ = self.request('/api/update/config', {'repo': 'https://github.com/Refedev/okulpano.git', 'branch': 'main'})
            self.assertEqual(code, 200)
            self.assertEqual(cfg_ok['repo'], 'Refedev/okulpano')

            # Applying without explicit confirm=True must fail and never restart (even when force=True)
            code, no_confirm, _ = self.request('/api/update/apply', {'confirm': False, 'force': True, 'target': sha_new})
            self.assertEqual(code, 400)
            self.assertFalse(restarted)

            code, applied, _ = self.request('/api/update/apply', {'confirm': True, 'target': sha_new})
            self.assertEqual(code, 200)
            self.assertTrue(applied['ok'])
            self.assertTrue(applied['restarting'])
            self.assertFalse(applied['forced'])
            self.assertEqual(restarted, [True])
            self.assertEqual((app_root / 'dist' / 'app.js').read_text(encoding='utf-8'), 'console.log(2);')

            # Local edit on the same commit can be overwritten via confirm=True, force=True while preserving .env
            (app_root / '.env').write_text('PORT=9090\n', encoding='utf-8')
            (app_root / 'dist' / 'app.js').write_text('console.log(999);', encoding='utf-8')
            self.server.updater._state['state'] = 'up_to_date'
            code, forced, _ = self.request('/api/update/apply', {'confirm': True, 'force': True})
            self.assertEqual(code, 200)
            self.assertTrue(forced['forced'])
            self.assertEqual((app_root / 'dist' / 'app.js').read_text(encoding='utf-8'), 'console.log(2);')
            self.assertEqual((app_root / '.env').read_text(encoding='utf-8'), 'PORT=9090\n')


class _FakeHTTPResponse:
    def __init__(self, payload, headers=None, status=200):
        self._raw = payload if isinstance(payload, (bytes, bytearray)) else json.dumps(payload).encode('utf-8')
        self.headers = headers or {}
        self.status = status

    def read(self, n=-1):
        return self._raw if n is None or n < 0 else self._raw[:n]

    def __enter__(self):
        return self

    def __exit__(self, *args):
        return False


def _make_release_zip(top_dir, files):
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, 'w', zipfile.ZIP_DEFLATED) as zf:
        for rel, content in files.items():
            zf.writestr(f'{top_dir}/{rel}', content)
    return buf.getvalue()


class UpdateTests(unittest.TestCase):
    def _make_app_dir(self, tmp_path):
        app_root = tmp_path / 'app'
        (app_root / 'dist').mkdir(parents=True)
        (app_root / 'data' / 'media').mkdir(parents=True)
        (app_root / 'server.py').write_text('X = 1\n', encoding='utf-8')
        (app_root / 'storage.py').write_text('Y = 1\n', encoding='utf-8')
        (app_root / 'importers.py').write_text('Z = 1\n', encoding='utf-8')
        (app_root / 'updater.py').write_text('U = 1\n', encoding='utf-8')
        (app_root / 'dist' / 'index.html').write_text('<html>old</html>', encoding='utf-8')
        (app_root / 'dist' / 'app.js').write_text('console.log("old");', encoding='utf-8')
        (app_root / 'package.json').write_text('{"version":"1.0.0"}', encoding='utf-8')
        (app_root / 'data' / 'media' / 'keep.png').write_bytes(b'KEEPPNG')
        return app_root

    def test_check_detects_available_update_and_etag_304(self):
        with tempfile.TemporaryDirectory() as tmp:
            app_root = self._make_app_dir(Path(tmp))
            store = Store(app_root / 'data', ROOT / 'seed.json')
            cur_sha = '1111111111111111111111111111111111111111'
            rem_sha = '2222222222222222222222222222222222222222'
            store.set('installed_commit', cur_sha)
            calls = []

            def opener(req, timeout=10):
                calls.append((req.full_url, req.headers.get('If-none-match', '')))
                if '/commits/' in req.full_url:
                    if req.headers.get('If-none-match') == '"tag-1"':
                        raise urllib.error.HTTPError(req.full_url, 304, 'Not Modified', {}, None)
                    return _FakeHTTPResponse({'sha': rem_sha, 'commit': {'message': 'Hata düzeltmeleri\nDetaylar', 'committer': {'date': '2026-12-07T18:00:00Z'}, 'author': {'name': 'Efe'}}, 'html_url': f'https://github.com/Refedev/okulpano/commit/{rem_sha}'}, {'ETag': '"tag-1"'})
                if '/compare/' in req.full_url:
                    return _FakeHTTPResponse({
                        'status': 'ahead',
                        'ahead_by': 2,
                        'html_url': f'https://github.com/Refedev/okulpano/compare/{cur_sha}...{rem_sha}',
                        'commits': [
                            {'sha': 'aaaaaaa' * 5 + 'aaaaa', 'commit': {'message': 'İlk değişiklik', 'committer': {'date': '2026-12-07T17:00:00Z'}}},
                            {'sha': rem_sha, 'commit': {'message': 'Hata düzeltmeleri', 'committer': {'date': '2026-12-07T18:00:00Z'}}},
                        ],
                    })
                raise AssertionError(req.full_url)

            upd = Updater(app_root, store, opener=opener)
            st1 = upd.check()
            self.assertTrue(st1['updateAvailable'])
            self.assertEqual(st1['state'], 'available')
            self.assertEqual(st1['aheadBy'], 2)
            self.assertEqual(len(st1['commits']), 2)
            self.assertEqual(st1['remoteShort'], '2222222')

            st2 = upd.check()
            self.assertEqual(calls[2][1], '"tag-1"')
            self.assertTrue(st2['updateAvailable'])
            self.assertEqual(st2['remoteShort'], '2222222')

    def test_check_marks_up_to_date_when_local_matches_or_is_ahead(self):
        with tempfile.TemporaryDirectory() as tmp:
            app_root = self._make_app_dir(Path(tmp))
            store = Store(app_root / 'data', ROOT / 'seed.json')
            cur_sha = '3333333333333333333333333333333333333333'
            rem_sha = '4444444444444444444444444444444444444444'
            store.set('installed_commit', cur_sha)

            def opener_same(req, timeout=10):
                return _FakeHTTPResponse({'sha': cur_sha, 'commit': {'message': 'Aynı', 'committer': {'date': '2026-12-07T18:00:00Z'}}})

            upd = Updater(app_root, store, opener=opener_same)
            st = upd.check()
            self.assertFalse(st['updateAvailable'])
            self.assertEqual(st['state'], 'up_to_date')

            def opener_behind(req, timeout=10):
                if '/compare/' in req.full_url:
                    return _FakeHTTPResponse({'status': 'behind', 'ahead_by': 0, 'commits': []})
                return _FakeHTTPResponse({'sha': rem_sha, 'commit': {'message': 'Eski uzak', 'committer': {'date': '2026-12-07T18:00:00Z'}}})

            upd2 = Updater(app_root, store, opener=opener_behind)
            st2 = upd2.check()
            self.assertFalse(st2['updateAvailable'])
            self.assertEqual(st2['state'], 'up_to_date')

    def test_check_handles_offline_without_raising(self):
        with tempfile.TemporaryDirectory() as tmp:
            app_root = self._make_app_dir(Path(tmp))
            store = Store(app_root / 'data', ROOT / 'seed.json')

            def opener_offline(req, timeout=10):
                raise urllib.error.URLError('network unreachable')

            upd = Updater(app_root, store, opener=opener_offline)
            st = upd.check(background=True)
            self.assertEqual(st['state'], 'offline')
            self.assertIn('İnternet', st['error'])
            self.assertFalse(st['updateAvailable'])

    def test_config_validates_github_repo_and_branch(self):
        self.assertEqual(parse_github_repo('https://github.com/Refedev/okulpano.git'), 'Refedev/okulpano')
        self.assertEqual(parse_github_repo('git@github.com:Refedev/okulpano.git'), 'Refedev/okulpano')
        self.assertEqual(validate_branch('main'), 'main')
        for bad in ('', 'https://gitlab.com/a/b', 'onlyone', '../evil'):
            with self.assertRaises(ValueError):
                parse_github_repo(bad)
        for bad_br in ('', 'a..b', '/main', 'main/'):
            with self.assertRaises(ValueError):
                validate_branch(bad_br)

    def test_apply_zipball_updates_files_preserves_data_and_rejects_broken_python(self):
        with tempfile.TemporaryDirectory() as tmp:
            app_root = self._make_app_dir(Path(tmp))
            store = Store(app_root / 'data', ROOT / 'seed.json')
            good_sha = '5555555555555555555555555555555555555555'
            bad_sha = '6666666666666666666666666666666666666666'

            good_zip = _make_release_zip('Refedev-okulpano-' + good_sha[:7], {
                'server.py': 'X = 2\n',
                'storage.py': 'Y = 2\n',
                'importers.py': 'Z = 2\n',
                'updater.py': 'U = 2\n',
                'dist/index.html': '<html>new</html>',
                'dist/app.js': 'console.log("new");',
                'package.json': '{"version":"1.2.0"}',
                '.env': 'PORT=9999\n',
                'data/okulpano.sqlite3': 'SHOULD_NOT_OVERWRITE',
                'data/media/keep.png': 'SHOULD_NOT_OVERWRITE',
            })
            (app_root / '.env').write_text('PORT=8181\n', encoding='utf-8')
            broken_py_zip = _make_release_zip('Refedev-okulpano-' + bad_sha[:7], {
                'server.py': 'def broken(:\n',
                'storage.py': 'Y = 3\n',
                'importers.py': 'Z = 3\n',
                'updater.py': 'U = 3\n',
                'dist/index.html': '<html>bad</html>',
                'dist/app.js': 'console.log("bad");',
            })
            traversal_zip = _make_release_zip('Refedev-okulpano-bad', {
                '../escape.txt': 'evil',
                'server.py': 'X = 9\n',
                'storage.py': 'Y = 9\n',
                'importers.py': 'Z = 9\n',
                'updater.py': 'U = 9\n',
                'dist/index.html': '<html>bad</html>',
                'dist/app.js': 'console.log("bad");',
            })

            blobs = {good_sha: good_zip, bad_sha: broken_py_zip, '7777777': traversal_zip}
            restarted = []

            upd = Updater(app_root, store, opener=lambda req, timeout=10: _FakeHTTPResponse(blobs[req.full_url.rsplit('/', 1)[-1]]))

            # Broken syntax archive must fail BEFORE touching existing files
            with self.assertRaisesRegex(RuntimeError, 'Python'):
                upd.apply(target_sha=bad_sha, on_before_restart=lambda: restarted.append(True))
            self.assertEqual((app_root / 'server.py').read_text(encoding='utf-8'), 'X = 1\n')
            self.assertFalse(restarted)

            # Path traversal entry must fail cleanly
            with self.assertRaisesRegex(RuntimeError, 'yol'):
                upd.apply(target_sha='7777777', on_before_restart=lambda: restarted.append(True))
            self.assertFalse(restarted)

            # Good archive updates code/dist while leaving data/ intact
            res = upd.apply(target_sha=good_sha, on_before_restart=lambda: restarted.append(True))
            self.assertTrue(res['ok'])
            self.assertEqual(restarted, [True])
            self.assertEqual((app_root / 'server.py').read_text(encoding='utf-8'), 'X = 2\n')
            self.assertEqual((app_root / 'dist' / 'app.js').read_text(encoding='utf-8'), 'console.log("new");')
            self.assertEqual((app_root / 'data' / 'media' / 'keep.png').read_bytes(), b'KEEPPNG')
            self.assertEqual((app_root / '.env').read_text(encoding='utf-8'), 'PORT=8181\n')
            self.assertTrue(store.state()['state']['settings']['school'])
            self.assertEqual(upd.current_commit(), good_sha)
            self.assertFalse(res['status']['updateAvailable'])

            # Same commit without force is rejected; with force=True overwrites local edit while keeping .env and data/
            (app_root / 'server.py').write_text('X = 999\n', encoding='utf-8')
            upd._state['state'] = 'up_to_date'
            with self.assertRaisesRegex(ValueError, 'güncel'):
                upd.apply(target_sha=good_sha, force=False)
            upd._state['state'] = 'up_to_date'
            res_force = upd.apply(target_sha=good_sha, force=True, on_before_restart=lambda: restarted.append(True))
            self.assertTrue(res_force['forced'])
            self.assertEqual((app_root / 'server.py').read_text(encoding='utf-8'), 'X = 2\n')
            self.assertEqual((app_root / '.env').read_text(encoding='utf-8'), 'PORT=8181\n')
            self.assertEqual((app_root / 'data' / 'media' / 'keep.png').read_bytes(), b'KEEPPNG')

    @unittest.skipUnless(shutil.which('git'), 'git gerektirir')
    def test_apply_git_fast_forward_and_dirty_tree_protection(self):
        with tempfile.TemporaryDirectory() as tmp:
            base = Path(tmp)
            bare = base / 'origin.git'
            seed = base / 'seed'
            work = base / 'clone'

            def git_run(cwd, *args):
                res = subprocess.run(
                    ['git', '-c', 'user.name=Test', '-c', 'user.email=test@example.com', *args],
                    cwd=str(cwd), capture_output=True, text=True, check=True,
                )
                return res.stdout.strip()

            subprocess.run(['git', 'init', '--bare', '-b', 'main', str(bare)], check=True, capture_output=True)
            subprocess.run(['git', 'clone', str(bare), str(seed)], check=True, capture_output=True)
            (seed / 'dist').mkdir()
            for name, content in {
                'server.py': 'V = 1\n',
                'storage.py': 'S = 1\n',
                'importers.py': 'I = 1\n',
                'updater.py': 'U = 1\n',
                'dist/index.html': '<html>1</html>',
                'dist/app.js': 'console.log(1);',
                'package.json': '{"version":"1.0.0"}',
            }.items():
                (seed / name).write_text(content, encoding='utf-8')
            git_run(seed, 'add', '.')
            git_run(seed, 'commit', '-m', 'Initial')
            git_run(seed, 'push', 'origin', 'HEAD:main')

            subprocess.run(['git', 'clone', '-b', 'main', str(bare), str(work)], check=True, capture_output=True)
            # Point origin at canonical GitHub URL + map it back to local bare repo via git config (offline)
            git_run(work, 'remote', 'set-url', 'origin', 'https://github.com/Refedev/okulpano.git')
            git_run(work, 'config', f'url.{bare.as_uri()}.insteadOf', 'https://github.com/Refedev/okulpano.git')

            # Push a new commit from seed
            (seed / 'server.py').write_text('V = 2\n', encoding='utf-8')
            git_run(seed, 'add', 'server.py')
            git_run(seed, 'commit', '-m', 'Second')
            git_run(seed, 'push', 'origin', 'main')
            new_sha = git_run(seed, 'rev-parse', 'HEAD')

            store = Store(work / 'data', ROOT / 'seed.json')
            (work / '.env').write_text('PORT=8888\n', encoding='utf-8')
            (work / 'data' / 'keep.txt').write_text('DATA_OK', encoding='utf-8')
            upd = Updater(work, store)
            self.assertEqual(upd.detect_mode('Refedev/okulpano'), 'git')
            # .env and data/ alone must not mark the working tree dirty
            self.assertFalse(upd.status()['dirty'])

            # Dirty working tree must be rejected safely on normal update
            (work / 'server.py').write_text('V = 999\n', encoding='utf-8')
            self.assertTrue(upd.status()['dirty'])
            with self.assertRaisesRegex(RuntimeError, 'yerel değişiklik'):
                upd.apply(target_sha=new_sha)
            self.assertEqual((work / 'server.py').read_text(encoding='utf-8'), 'V = 999\n')

            # Restore clean state -> fast-forward update succeeds even with .env present
            git_run(work, 'checkout', '--', 'server.py')
            res = upd.apply(target_sha=new_sha)
            self.assertEqual(res['mode'], 'git')
            self.assertEqual((work / 'server.py').read_text(encoding='utf-8'), 'V = 2\n')
            self.assertEqual(upd.current_commit(), new_sha)
            self.assertEqual((work / '.env').read_text(encoding='utf-8'), 'PORT=8888\n')

            # Diverged local history + dirty tracked file + untracked extra file -> force=True succeeds and preserves data/ & .env
            (work / 'server.py').write_text('V = 777\n', encoding='utf-8')
            git_run(work, 'add', 'server.py')
            git_run(work, 'commit', '-m', 'Local diverged')
            (work / 'server.py').write_text('V = 888\n', encoding='utf-8')
            (work / 'extra_conflict.txt').write_text('SHOULD_BE_REMOVED', encoding='utf-8')

            # Advance origin with another commit that touches the same untracked path
            (seed / 'server.py').write_text('V = 3\n', encoding='utf-8')
            (seed / 'extra_conflict.txt').write_text('FROM_REMOTE', encoding='utf-8')
            git_run(seed, 'add', 'server.py', 'extra_conflict.txt')
            git_run(seed, 'commit', '-m', 'Third')
            git_run(seed, 'push', 'origin', 'main')
            third_sha = git_run(seed, 'rev-parse', 'HEAD')

            upd = Updater(work, store)
            with self.assertRaisesRegex(RuntimeError, 'yerel değişiklik'):
                upd.apply(target_sha=third_sha, force=False)

            res_forced = upd.apply(target_sha=third_sha, force=True)
            self.assertTrue(res_forced['forced'])
            self.assertEqual(upd.current_commit(), third_sha)
            self.assertEqual((work / 'server.py').read_text(encoding='utf-8'), 'V = 3\n')
            self.assertEqual((work / 'extra_conflict.txt').read_text(encoding='utf-8'), 'FROM_REMOTE')
            self.assertEqual((work / '.env').read_text(encoding='utf-8'), 'PORT=8888\n')
            self.assertEqual((work / 'data' / 'keep.txt').read_text(encoding='utf-8'), 'DATA_OK')
            self.assertFalse(upd.status()['dirty'])


class EnvConfigTests(unittest.TestCase):
    def test_load_env_file_parses_quotes_comments_export_and_bom(self):
        with tempfile.TemporaryDirectory() as tmp:
            env_path = Path(tmp) / '.env'
            content = (
                '\ufeff# Yorum satiri\n'
                '\n'
                'PORT=9090 # inline yorum\n'
                'export HOST = "127.0.0.1"\n'
                "DATA_DIR='custom_data'\n"
                'ESCAPED="line1\\nline2\\t\\"ok\\"\\\\"\n'
                'URL_WITH_HASH=https://example.com/#frag\n'
            )
            env_path.write_text(content, encoding='utf-8')
            parsed = load_env_file(env_path)
            self.assertEqual(parsed['PORT'], '9090')
            self.assertEqual(parsed['HOST'], '127.0.0.1')
            self.assertEqual(parsed['DATA_DIR'], 'custom_data')
            self.assertEqual(parsed['ESCAPED'], 'line1\nline2\t"ok"\\')
            self.assertEqual(parsed['URL_WITH_HASH'], 'https://example.com/#frag')
            self.assertEqual(load_env_file(Path(tmp) / 'missing.env'), {})

    def test_resolve_server_config_precedence_and_validation(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / '.env').write_text(
                'HOST=127.0.0.1\nPORT=9100\nDATA_DIR=okul_veri\nNO_UPDATE_CHECK=true\nUPDATE_REPO=Okul/pano\nUPDATE_BRANCH=release\n',
                encoding='utf-8',
            )
            cfg = resolve_server_config([], root=root, environ={})
            self.assertEqual(cfg['host'], '127.0.0.1')
            self.assertEqual(cfg['port'], 9100)
            self.assertEqual(Path(cfg['data_dir']), root / 'okul_veri')
            self.assertTrue(cfg['no_update_check'])
            self.assertEqual(cfg['update_repo'], 'Okul/pano')
            self.assertEqual(cfg['update_branch'], 'release')

            # os.environ overrides .env, OKULPANO_* takes precedence over short alias
            cfg_env = resolve_server_config([], root=root, environ={'PORT': '9200', 'OKULPANO_PORT': '9300', 'NO_UPDATE_CHECK': 'false'})
            self.assertEqual(cfg_env['port'], 9300)
            self.assertFalse(cfg_env['no_update_check'])

            # CLI args override everything
            cfg_cli = resolve_server_config(['--port', '8088', '--host', '0.0.0.0', '--no-update-check'], root=root, environ={'OKULPANO_PORT': '9300'})
            self.assertEqual(cfg_cli['port'], 8088)
            self.assertEqual(cfg_cli['host'], '0.0.0.0')
            self.assertTrue(cfg_cli['no_update_check'])

            # Custom --env-file missing should exit cleanly
            with self.assertRaises(SystemExit):
                resolve_server_config(['--env-file', 'yok.env'], root=root, environ={})

            # Invalid port or bool rejected
            for bad_port in ('0', '65536', 'abc'):
                with self.assertRaises(ValueError):
                    parse_port(bad_port)
            with self.assertRaises(ValueError):
                parse_bool('belki')

            # Default update repo/branch passed to Updater
            store = Store(root / 'data2', ROOT / 'seed.json')
            upd = Updater(root, store, default_repo=cfg['update_repo'], default_branch=cfg['update_branch'])
            self.assertEqual(upd.get_config(), {'repo': 'Okul/pano', 'branch': 'release'})


if __name__ == '__main__':
    unittest.main()
