import base64
import copy
import csv
import http.client
import io
import json
import tempfile
import threading
import unittest
import zipfile
from pathlib import Path

from importers import import_table, read_csv, read_xlsx, validate_records
from server import ROOT, Server, media_type, validate_state
from storage import Conflict, Store


def xlsx(rows):
    def cell(col, row, value):
        from xml.sax.saxutils import escape
        return f'<c r="{chr(65+col)}{row}" t="inlineStr"><is><t>{escape(str(value))}</t></is></c>'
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


if __name__ == '__main__':
    unittest.main()
