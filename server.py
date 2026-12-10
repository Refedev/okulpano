#!/usr/bin/env python3
"""OkulPano local server. Python 3.10+, no third-party dependencies."""
import argparse
import copy
import datetime as dt
import getpass
import ipaddress
import json
import mimetypes
import os
import re
import secrets
import socket
import subprocess
import sys
import threading
import time
import uuid
from collections import defaultdict, deque
from http import HTTPStatus
from http.cookies import SimpleCookie
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, unquote, urlsplit

from importers import import_table, validate_records
from storage import Conflict, Store
from updater import UpdateBusy, Updater

ROOT = Path(__file__).resolve().parent
TYPES = {'classrooms', 'next_classrooms', 'free_rooms', 'duty', 'announcements', 'school_summary', 'lesson', 'bells', 'clock', 'date', 'countdown', 'quote', 'text', 'list', 'scoreboard', 'word', 'image', 'slideshow', 'video', 'events', 'exams', 'menu', 'birthday', 'achievements', 'clubs', 'book', 'project', 'reminder', 'counter', 'weather', 'welcome', 'values', 'rules', 'contact', 'emergency'}
MEDIA_PATH = re.compile(r'/media/[a-f0-9-]{36}\.(?:png|jpg|webp|gif|mp4|webm)\Z')
TIME = re.compile(r'(?:[01]\d|2[0-3]):[0-5]\d\Z')
DATE = re.compile(r'\d{4}-\d{2}-\d{2}\Z')
TARGET_DT = re.compile(r'\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)?\Z')
COLOR = re.compile(r'#[0-9a-fA-F]{6}\Z')
NON_VIDEO_FTYP = (b'heic', b'heix', b'hevc', b'hevx', b'mif1', b'msf1', b'avif', b'avis')
LIMIT_JSON = 16 * 1024 * 1024
LIMIT_MEDIA = 25 * 1024 * 1024


def local_ipv4_addresses():
    candidates = []
    try:
        sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        try:
            sock.connect(('192.0.2.1', 80))
            candidates.append(sock.getsockname()[0])
        finally:
            sock.close()
    except OSError:
        pass
    try:
        for info in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET):
            candidates.append(info[4][0])
    except OSError:
        pass
    preferred, link_local = [], []
    seen = set()
    for addr in candidates:
        if not addr or addr in seen or addr == '0.0.0.0' or addr.startswith('127.'):
            continue
        seen.add(addr)
        if addr.startswith('169.254.'):
            link_local.append(addr)
        else:
            preferred.append(addr)
    return (preferred or link_local)[:4]


def require_string(obj, key, limit=200, empty=True):
    value = obj.get(key)
    if not isinstance(value, str) or len(value) > limit or (not empty and not value.strip()):
        raise ValueError(f'Geçersiz alan: {key}.')
    return value


def validate_state(state):
    if not isinstance(state, dict):
        raise ValueError('Pano verisi nesne olmalı.')
    settings = state.get('settings')
    if not isinstance(settings, dict):
        raise ValueError('Pano ayarları gerekli.')
    for key, limit in [('school', 100), ('subtitle', 160), ('ticker', 1000)]:
        require_string(settings, key, limit, key != 'school')
    if settings.get('ratio') not in ('16:9', '9:16', '4:3') or settings.get('theme') not in ('light', 'dark'):
        raise ValueError('Geçersiz ekran oranı veya tema.')
    if not isinstance(settings.get('accent'), str) or not COLOR.fullmatch(settings['accent']):
        raise ValueError('Geçersiz vurgu rengi.')
    logo = require_string(settings, 'logo', 100)
    if logo and not MEDIA_PATH.fullmatch(logo):
        raise ValueError('Logo cihazdaki bir medya dosyası olmalı.')
    periods = settings.get('periods')
    if not isinstance(periods, list) or not 1 <= len(periods) <= 12:
        raise ValueError('1–12 ders saati tanımlanmalı.')
    last = ''
    for p in periods:
        if not isinstance(p, list) or len(p) != 2 or any(not isinstance(v, str) or not TIME.fullmatch(v) for v in p) or p[0] >= p[1] or p[0] < last:
            raise ValueError('Ders saatleri sıralı ve çakışmasız olmalı.')
        last = p[1]
    pages = state.get('pages', [{'id': 'main', 'title': 'Günlük pano'}])
    if not isinstance(pages, list) or not 1 <= len(pages) <= 12:
        raise ValueError('Panoda 1–12 sayfa bulunmalı.')
    page_widgets = {}
    for page in pages:
        if not isinstance(page, dict):
            raise ValueError('Geçersiz sayfa.')
        page_id = require_string(page, 'id', 100, False)
        require_string(page, 'title', 60, False)
        if page_id in page_widgets:
            raise ValueError('Sayfa kimliği tekrarlanamaz.')
        page_widgets[page_id] = []
    widgets = state.get('widgets')
    if not isinstance(widgets, list) or len(widgets) > 40 * len(pages):
        raise ValueError('Sayfa başına en fazla 40 widget olabilir.')
    seen = set()
    for w in widgets:
        if not isinstance(w, dict) or w.get('type') not in TYPES:
            raise ValueError('Geçersiz widget türü.')
        page_id = w.get('page', 'main')
        if not isinstance(page_id, str) or page_id not in page_widgets:
            raise ValueError('Widget’ın sayfası bulunamadı.')
        neighbors = page_widgets[page_id]
        if len(neighbors) >= 40:
            raise ValueError('Sayfa başına en fazla 40 widget olabilir.')
        wid = require_string(w, 'id', 100, False)
        if wid in seen:
            raise ValueError('Widget kimliği tekrarlanamaz.')
        seen.add(wid)
        require_string(w, 'title', 80)
        if any(type(w.get(k)) is not int for k in ('x', 'y', 'w', 'h')):
            raise ValueError('Widget konumları tam sayı olmalı.')
        if w['x'] < 0 or w['y'] < 0 or not 2 <= w['w'] <= 12 or not 2 <= w['h'] <= 8 or w['x'] + w['w'] > 12 or w['y'] + w['h'] > 8:
            raise ValueError('Widget pano sınırları dışında.')
        if any(w['x'] < v['x'] + v['w'] and w['x'] + w['w'] > v['x'] and w['y'] < v['y'] + v['h'] and w['y'] + w['h'] > v['y'] for v in neighbors):
            raise ValueError('Widget’lar birbiriyle çakışamaz.')
        neighbors.append(w)
        if not isinstance(w.get('color'), str) or not COLOR.fullmatch(w['color']):
            raise ValueError('Geçersiz widget rengi.')
        for k in ('text', 'subtitle', 'items', 'value', 'unit', 'target', 'label'):
            require_string(w, k, 10000 if k in ('items', 'text') else 400)
        if w['target']:
            if not TARGET_DT.fullmatch(w['target']):
                raise ValueError('Geçersiz geri sayım tarihi.')
            try:
                dt.datetime.fromisoformat(w['target'].replace('Z', '+00:00'))
            except ValueError as exc:
                raise ValueError('Geçersiz geri sayım tarihi.') from exc
        if w.get('fit') not in ('cover', 'contain') or not isinstance(w.get('media'), list) or len(w['media']) > 100:
            raise ValueError('Geçersiz medya seçimi.')
        if w.get('scroll', 'page') not in ('page', 'smooth'):
            raise ValueError('Geçersiz kaydırma modu.')
        for k, lo, hi in [('interval', 3, 120), ('period', 0, 12), ('limit', 1, 12)]:
            if type(w.get(k)) is not int or not lo <= w[k] <= hi:
                raise ValueError(f'Widget {k} değeri {lo}–{hi} arasında olmalı.')
    validate_records(state.get('classrooms'), 'classrooms')
    validate_records(state.get('duty'), 'duty')
    for kind in ('classrooms', 'duty'):
        ids = [require_string(r, 'id', 100, False) for r in state[kind]]
        if len(ids) != len(set(ids)):
            raise ValueError('Kayıt kimlikleri benzersiz olmalı.')
    announcements = state.get('announcements')
    if not isinstance(announcements, list) or len(announcements) > 200:
        raise ValueError('En fazla 200 duyuru olabilir.')
    ann_ids = set()
    for a in announcements:
        if not isinstance(a, dict):
            raise ValueError('Geçersiz duyuru.')
        aid = require_string(a, 'id', 100, False)
        if aid in ann_ids:
            raise ValueError('Duyuru kimlikleri benzersiz olmalı.')
        ann_ids.add(aid)
        for k, lim in [('title', 160), ('text', 1500), ('tag', 40), ('date', 10), ('end', 10)]:
            require_string(a, k, lim)
        for key in ('date', 'end'):
            if a[key]:
                if not DATE.fullmatch(a[key]):
                    raise ValueError('Duyuru tarihi YYYY-AA-GG biçiminde geçerli bir tarih olmalı.')
                try:
                    dt.date.fromisoformat(a[key])
                except ValueError as exc:
                    raise ValueError('Duyuru tarihi YYYY-AA-GG biçiminde geçerli bir tarih olmalı.') from exc
        if a['date'] and a['end'] and a['date'] > a['end']:
            raise ValueError('Duyurunun bitişi başlangıcından önce olamaz.')
    media = state.get('media')
    if not isinstance(media, list) or len(media) > 500:
        raise ValueError('En fazla 500 medya kaydı olabilir.')
    media_ids = set()
    for m in media:
        if not isinstance(m, dict):
            raise ValueError('Geçersiz medya kaydı.')
        mid = require_string(m, 'id', 100, False)
        if mid in media_ids:
            raise ValueError('Medya kimlikleri benzersiz olmalı.')
        media_ids.add(mid)
        require_string(m, 'name', 250)
        if not MEDIA_PATH.fullmatch(require_string(m, 'url', 100)):
            raise ValueError('Medya adresi cihazdaki bir dosya olmalı.')
        if m.get('type') not in ('image/png', 'image/jpeg', 'image/webp', 'image/gif', 'video/mp4', 'video/webm'):
            raise ValueError('Desteklenmeyen medya türü.')
    for w in widgets:
        if any(not isinstance(mid, str) or mid not in media_ids for mid in w['media']):
            raise ValueError('Widget’ın medya kaydı bulunamadı.')


def media_type(content):
    if content.startswith(b'\x89PNG\r\n\x1a\n'):
        return 'png', 'image/png'
    if content.startswith(b'\xff\xd8\xff'):
        return 'jpg', 'image/jpeg'
    if content.startswith((b'GIF87a', b'GIF89a')):
        return 'gif', 'image/gif'
    if content.startswith(b'RIFF') and content[8:12] == b'WEBP':
        return 'webp', 'image/webp'
    if content[4:8] == b'ftyp':
        if len(content) >= 12 and content[8:12].lower() in NON_VIDEO_FTYP:
            raise ValueError('Dosya PNG, JPEG, WebP, GIF, MP4 veya WebM olmalı.')
        return 'mp4', 'video/mp4'
    if content.startswith(b'\x1aE\xdf\xa3') and b'webm' in content[:4096]:
        return 'webm', 'video/webm'
    raise ValueError('Dosya PNG, JPEG, WebP, GIF, MP4 veya WebM olmalı.')


def build_setup_state(base_state, seed_path, body):
    next_state = copy.deepcopy(base_state)
    seed = json.loads(Path(seed_path).read_text(encoding='utf-8'))
    if 'settings' in body:
        incoming = body.get('settings')
        if not isinstance(incoming, dict):
            raise ValueError('Pano ayarları nesne olmalı.')
        settings = dict(next_state.get('settings', {}))
        for key in ('school', 'subtitle', 'ticker', 'ratio', 'theme', 'accent', 'periods'):
            if key in incoming:
                val = incoming[key]
                if key in ('school', 'subtitle') and isinstance(val, str):
                    val = val.strip()
                settings[key] = val
        settings.setdefault('subtitle', '')
        next_state['settings'] = settings
    if 'layout' in body:
        layout = body.get('layout')
        if layout == 'classic':
            next_state['pages'] = copy.deepcopy(seed['pages'])
            next_state['widgets'] = copy.deepcopy(seed['widgets'])
        elif layout == 'schedule':
            next_state['pages'] = [{'id': 'main', 'title': 'Derslikler ve nöbet'}]
            next_state['widgets'] = [
                {**copy.deepcopy(w), 'id': str(uuid.uuid4()), 'page': 'main'}
                for w in seed['widgets']
                if w.get('page') == 'details'
            ]
        elif layout == 'empty':
            next_state['pages'] = [{'id': 'main', 'title': 'Günlük pano'}]
            next_state['widgets'] = []
        else:
            raise ValueError('Geçersiz başlangıç yerleşimi.')
    period_count = len(next_state.get('settings', {}).get('periods') or [])
    for w in next_state.get('widgets', []):
        if isinstance(w, dict) and isinstance(w.get('period'), int) and w['period'] > period_count:
            w['period'] = 0
    data_mode = body.get('dataMode', 'sample')
    if data_mode not in ('sample', 'clean'):
        raise ValueError('Geçersiz veri başlangıç modu.')
    if data_mode == 'clean':
        next_state['classrooms'] = []
        next_state['duty'] = []
        next_state['announcements'] = []
    for kind in ('classrooms', 'duty'):
        if kind in body and body[kind] is not None:
            raw_rows = body[kind]
            if not isinstance(raw_rows, list):
                raise ValueError('Tablo verisi liste olmalı.')
            normalized = []
            for row in raw_rows:
                if not isinstance(row, dict):
                    raise ValueError('Tablo satırları nesne olmalı.')
                item = {}
                for k, v in row.items():
                    item[k] = v.strip() if isinstance(v, str) else v
                if not isinstance(item.get('id'), str) or not item['id'].strip():
                    item['id'] = str(uuid.uuid4())
                if item.get('tarih'):
                    item['gun'] = ''
                if kind == 'classrooms' and isinstance(item.get('ders'), (int, float)) and not isinstance(item.get('ders'), bool):
                    if float(item['ders']).is_integer():
                        item['ders'] = int(item['ders'])
                normalized.append(item)
            next_state[kind] = normalized
    ann = body.get('announcement')
    if ann is not None:
        if not isinstance(ann, dict):
            raise ValueError('Duyuru nesne olmalı.')
        title = ann.get('title', '')
        text = ann.get('text', '')
        tag = ann.get('tag', 'DUYURU')
        date = ann.get('date', '')
        end = ann.get('end', '')
        if not all(isinstance(v, str) for v in (title, text, tag, date, end)):
            raise ValueError('Geçersiz duyuru alanı.')
        title, text, tag, date, end = title.strip(), text.strip(), tag.strip(), date.strip(), end.strip()
        if title or text:
            if not (title and text):
                raise ValueError('İlk duyuru için hem başlık hem metin girin.')
            next_state['announcements'] = [
                {'id': str(uuid.uuid4()), 'title': title, 'text': text, 'tag': tag or 'DUYURU', 'date': date, 'end': end, 'featured': True},
                *next_state.get('announcements', []),
            ]
    validate_state(next_state)
    return next_state


class Server(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = True

    def __init__(self, address, store, updater=None):
        super().__init__(address, Handler)
        self.store = store
        self.limits = defaultdict(deque)
        self.lock = threading.Lock()
        self.slots = threading.BoundedSemaphore(16)
        self.boot_id = secrets.token_hex(8)
        self.restart_requested = False
        self.updater = updater or Updater(ROOT, store)

    def request_restart(self, delay=0.4):
        with self.lock:
            if self.restart_requested:
                return
            self.restart_requested = True

        def _stop():
            time.sleep(delay)
            self.shutdown()

        threading.Thread(target=_stop, daemon=True).start()

    def process_request(self, request, client_address):
        if not self.slots.acquire(blocking=False):
            request.close()
            return
        try:
            super().process_request(request, client_address)
        except Exception:
            self.slots.release()
            raise

    def process_request_thread(self, request, client_address):
        try:
            request.settimeout(30)
            super().process_request_thread(request, client_address)
        finally:
            self.slots.release()


class Handler(BaseHTTPRequestHandler):
    server_version = 'OkulPano/1.0'
    # Short-lived requests avoid an idle thread for every Chromium keep-alive
    # connection; the board polls rather than keeping a persistent socket.
    protocol_version = 'HTTP/1.0'

    def log_message(self, fmt, *args):
        # Never log request bodies, passwords, cookies or session values.
        print(f"{self.client_address[0]} {self.log_date_time_string()} {fmt % args}", flush=True)

    def log_request(self, code='-', size='-'):
        # Avoid writing a poll record to the SD card every five seconds.
        if self.command in ('GET', 'HEAD') and str(code) in ('200', '206'):
            return
        super().log_request(code, size)

    def headers_common(self):
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('Referrer-Policy', 'same-origin')
        self.send_header('X-Frame-Options', 'DENY')
        self.send_header('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' data: blob:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'")

    def json(self, data, status=200, cookie=None):
        content = json.dumps(data, ensure_ascii=False).encode()
        self.send_response(status)
        self.headers_common()
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(content)))
        self.send_header('Cache-Control', 'no-store')
        if cookie:
            self.send_header('Set-Cookie', cookie)
        self.end_headers()
        if self.command != 'HEAD':
            self.wfile.write(content)

    def cookie_token(self):
        try:
            cookie = SimpleCookie(self.headers.get('Cookie', ''))
            return cookie['okulpano_session'].value if 'okulpano_session' in cookie else ''
        except Exception:
            return ''

    def authenticate(self, mutate=False):
        token = self.cookie_token()
        csrf = self.server.store.session(token) if token else None
        if not csrf:
            self.json({'error': 'Oturum sona erdi. Sayfayı yenileyip giriş yapın.'}, 401)
            return False
        if mutate and not secrets.compare_digest(self.headers.get('X-CSRF-Token', ''), csrf):
            self.json({'error': 'Geçersiz oturum doğrulaması. Sayfayı yenileyin.'}, 403)
            return False
        return csrf

    def read_body(self, limit=LIMIT_JSON):
        try:
            n = int(self.headers.get('Content-Length', '-1'))
        except ValueError:
            n = -1
        if n < 0 or n > limit:
            self.close_connection = True
            raise ValueError(f'İstek boyutu en fazla {limit // 1024 // 1024} MB olabilir.')
        content = self.rfile.read(n)
        if len(content) != n:
            raise ValueError('Dosya aktarımı tamamlanmadı.')
        return content

    def read_json(self):
        if not self.headers.get('Content-Type', '').startswith('application/json'):
            raise ValueError('JSON içerik türü gerekli.')
        try:
            body = json.loads(self.read_body())
        except (json.JSONDecodeError, UnicodeDecodeError) as exc:
            raise ValueError('Geçersiz JSON.') from exc
        if not isinstance(body, dict):
            raise ValueError('JSON nesnesi gerekli.')
        return body

    def origin_ok(self):
        origin = self.headers.get('Origin')
        if self.headers.get('Sec-Fetch-Site') == 'cross-site':
            return False
        host = self.headers.get('Host', '').lower()
        return not origin or origin.lower() in ('http://' + host, 'https://' + host)

    def session_response(self):
        token, csrf = self.server.store.create_session()
        self.json({'ok': True, 'csrf': csrf}, cookie=f'okulpano_session={token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=43200')

    def do_HEAD(self):
        self.do_GET()

    def do_GET(self):
        try:
            path = urlsplit(self.path).path
            if path == '/api/status':
                token = self.cookie_token()
                csrf = self.server.store.session(token) if token else None
                configured = self.server.store.configured()
                accent = self.server.store.state()['state'].get('settings', {}).get('accent', '#247b64') if configured else '#247b64'
                self.json({
                    'configured': configured,
                    'authenticated': bool(csrf),
                    'csrf': csrf,
                    'can_setup': True,
                    'accent': accent,
                    'addresses': local_ipv4_addresses() if not configured else [],
                    'port': self.server.server_port,
                    'bootId': self.server.boot_id,
                })
            elif path == '/api/board':
                configured = self.server.store.configured()
                payload = self.server.store.state(published=True)
                self.json({
                    **payload,
                    'configured': configured,
                    'addresses': local_ipv4_addresses() if not configured else [],
                    'port': self.server.server_port,
                    'bootId': self.server.boot_id,
                })
            elif path == '/api/admin/state':
                if self.authenticate():
                    self.json(self.server.store.state())
            elif path == '/api/update/status':
                if self.authenticate():
                    self.json({**self.server.updater.status(), 'bootId': self.server.boot_id})
            elif path.startswith('/api/'):
                self.json({'error': 'API adresi bulunamadı.'}, 404)
            else:
                self.serve_file(path)
        except (BrokenPipeError, ConnectionResetError, TimeoutError):
            return
        except (ValueError, OSError) as exc:
            self.json({'error': str(exc)}, 400)

    def do_POST(self):
        path = urlsplit(self.path).path
        try:
            if not self.origin_ok():
                self.close_connection = True
                self.json({'error': 'Başka kaynaktan gelen istek reddedildi.'}, 403)
                return
            if path in ('/api/setup', '/api/login'):
                body = self.read_json()
                password = body.get('password', '')
                if path == '/api/setup':
                    if self.server.store.configured():
                        raise Conflict('Yönetici zaten oluşturulmuş.')
                    wizard_keys = {'settings', 'dataMode', 'layout', 'classrooms', 'duty', 'announcement', 'publish'}
                    if wizard_keys & body.keys():
                        next_state = build_setup_state(self.server.store.state()['state'], ROOT / 'seed.json', body)
                        self.server.store.complete_setup(password, next_state, publish=bool(body.get('publish', True)))
                    else:
                        self.server.store.complete_setup(password)
                else:
                    ip = self.client_address[0]
                    with self.server.lock:
                        attempts = self.server.limits[ip]
                        while attempts and attempts[0] < time.time() - 300:
                            attempts.popleft()
                        limited = len(attempts) >= 10
                        if not limited:
                            attempts.append(time.time())
                    if limited:
                        self.json({'error': 'Çok fazla giriş denemesi. 5 dakika bekleyin.'}, 429)
                        return
                    if not self.server.store.check_password(password):
                        self.json({'error': 'Şifre doğru değil.'}, 401)
                        return
                    with self.server.lock:
                        self.server.limits.pop(ip, None)
                self.session_response()
                return
            if path == '/api/setup/import':
                if self.server.store.configured():
                    raise Conflict('İlk kurulum zaten tamamlanmış.')
                content = self.read_body(8 * 1024 * 1024)
                kind = parse_qs(urlsplit(self.path).query).get('kind', [''])[0]
                name = unquote(self.headers.get('X-File-Name', ''))
                self.json(import_table(content, name, kind))
                return
            if not self.authenticate(mutate=True):
                self.close_connection = True
                return
            if path == '/api/media':
                content = self.read_body(LIMIT_MEDIA)
                ext, mime = media_type(content)
                mid = str(uuid.uuid4())
                name = re.sub(r'[\x00-\x1f\x7f]+', ' ', unquote(self.headers.get('X-File-Name', 'medya'))).strip()[:250] or 'medya'
                self.server.store.media.mkdir(parents=True, exist_ok=True)
                file = self.server.store.media / (mid + '.' + ext)
                file.write_bytes(content)
                self.json({'id': mid, 'name': name, 'url': '/media/' + file.name, 'type': mime})
            elif path == '/api/import':
                content = self.read_body(8 * 1024 * 1024)
                kind = parse_qs(urlsplit(self.path).query).get('kind', [''])[0]
                name = unquote(self.headers.get('X-File-Name', ''))
                self.json(import_table(content, name, kind))
            elif path == '/api/draft':
                body = self.read_json()
                validate_state(body.get('state'))
                revision = self.server.store.save(body['state'], body.get('revision'))
                self.json({'revision': revision})
            elif path == '/api/publish':
                body = self.read_json()
                data = self.server.store.state()
                if body.get('revision') != data['revision']:
                    raise Conflict('Taslak değişti. Sayfayı yenileyip yeniden yayınlayın.')
                current = data['state']
                validate_state(current)
                missing = [m['name'] for m in current['media'] if not (self.server.store.media / m['url'].rsplit('/', 1)[-1]).is_file()]
                if missing:
                    raise ValueError('Yedekteki medya dosyaları bulunamadı: ' + ', '.join(missing[:5]))
                logo = current['settings'].get('logo', '')
                if logo and not (self.server.store.media / logo.rsplit('/', 1)[-1]).is_file():
                    raise ValueError('Okul logosu dosyası cihazda bulunamadı.')
                self.json({'publishedAt': self.server.store.publish(body.get('revision'))})
            elif path == '/api/logout':
                self.read_json()
                self.server.store.logout(self.cookie_token())
                self.json({'ok': True}, cookie='okulpano_session=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0')
            elif path == '/api/password':
                body = self.read_json()
                if not self.server.store.check_password(body.get('current', '')):
                    self.json({'error': 'Mevcut şifre doğru değil.'}, 401)
                    return
                self.server.store.set_password(body.get('password'))
                self.session_response()
            elif path == '/api/update/check':
                self.read_json()
                self.json({**self.server.updater.check(), 'bootId': self.server.boot_id})
            elif path == '/api/update/config':
                body = self.read_json()
                self.json({**self.server.updater.set_config(body.get('repo', ''), body.get('branch', '')), 'bootId': self.server.boot_id})
            elif path == '/api/update/apply':
                body = self.read_json()
                if body.get('confirm') is not True:
                    raise ValueError('Güncelleme için kullanıcı onayı gereklidir.')
                result = self.server.updater.apply(
                    target_sha=str(body.get('target', '') or '').strip(),
                    on_before_restart=self.server.request_restart,
                    force=bool(body.get('force', False)),
                )
                self.json({**result, 'bootId': self.server.boot_id})
            else:
                self.close_connection = True
                self.json({'error': 'API adresi bulunamadı.'}, 404)
        except (Conflict, UpdateBusy) as exc:
            self.json({'error': str(exc)}, 409)
        except (ValueError, KeyError, TypeError, OverflowError, RuntimeError) as exc:
            self.json({'error': str(exc)}, 400)
        except (BrokenPipeError, ConnectionResetError, TimeoutError):
            return
        except OSError:
            self.json({'error': 'Dosya kaydedilemedi. Disk alanını ve izinleri kontrol edin.'}, 500)

    def serve_file(self, path):
        if path.startswith('/media/'):
            if not MEDIA_PATH.fullmatch(path):
                self.json({'error': 'Dosya bulunamadı.'}, 404)
                return
            file = self.server.store.media / path.rsplit('/', 1)[-1]
        else:
            if path in ('/', '/admin', '/admin/', '/display', '/display/', '/setup', '/setup/'):
                path = '/index.html'
            base = (ROOT / 'dist').resolve()
            file = (base / unquote(path).lstrip('/')).resolve()
            if not file.is_relative_to(base):
                self.json({'error': 'Dosya bulunamadı.'}, 404)
                return
        if not file.is_file():
            self.json({'error': 'Dosya bulunamadı.'}, 404)
            return
        size = file.stat().st_size
        start, end = 0, size - 1
        range_header = self.headers.get('Range', '')
        status = 200
        if range_header:
            match = re.fullmatch(r'bytes=(\d*)-(\d*)', range_header)
            if not match or not any(match.groups()):
                self.json({'error': 'Geçersiz aralık.'}, 416)
                return
            a, b = match.groups()
            if not a:
                start = max(0, size - int(b))
            else:
                start, end = int(a), min(int(b) if b else size - 1, size - 1)
            if start > end or start >= size:
                self.send_response(416)
                self.send_header('Content-Range', f'bytes */{size}')
                self.send_header('Content-Length', '0')
                self.end_headers()
                return
            status = 206
        self.send_response(status)
        self.headers_common()
        mime = mimetypes.guess_type(file.name)[0] or 'application/octet-stream'
        if file.suffix == '.js':
            mime = 'text/javascript'
        self.send_header('Content-Type', mime + ('; charset=utf-8' if mime.startswith('text/') or mime in ('application/json', 'image/svg+xml') else ''))
        self.send_header('Content-Length', str(end - start + 1))
        self.send_header('Accept-Ranges', 'bytes')
        self.send_header('Cache-Control', 'public, max-age=31536000, immutable' if path.startswith('/media/') else 'no-cache')
        if status == 206:
            self.send_header('Content-Range', f'bytes {start}-{end}/{size}')
        self.end_headers()
        if self.command == 'HEAD':
            return
        with file.open('rb') as source:
            source.seek(start)
            remaining = end - start + 1
            while remaining:
                chunk = source.read(min(65536, remaining))
                if not chunk:
                    break
                self.wfile.write(chunk)
                remaining -= len(chunk)


_ENV_ESCAPES = {'"': '"', '\\': '\\', 'n': '\n', 'r': '\r', 't': '\t'}


def _unescape_double_quoted(raw):
    out = []
    i = 0
    while i < len(raw):
        ch = raw[i]
        if ch == '\\' and i + 1 < len(raw) and raw[i + 1] in _ENV_ESCAPES:
            out.append(_ENV_ESCAPES[raw[i + 1]])
            i += 2
        else:
            out.append(ch)
            i += 1
    return ''.join(out)


def load_env_file(path):
    p = Path(path)
    if not p.is_file():
        return {}
    values = {}
    for raw_line in p.read_text(encoding='utf-8-sig').splitlines():
        line = raw_line.strip()
        if not line or line.startswith('#'):
            continue
        if line.startswith('export ') and '=' in line[7:]:
            line = line[7:].lstrip()
        if '=' not in line:
            continue
        key, val = line.split('=', 1)
        key = key.strip()
        if not key or not re.fullmatch(r'[A-Za-z_][A-Za-z0-9_]*', key):
            continue
        val = val.strip()
        if len(val) >= 2 and val[0] == '"' and val[-1] == '"':
            val = _unescape_double_quoted(val[1:-1])
        elif len(val) >= 2 and val[0] == "'" and val[-1] == "'":
            val = val[1:-1]
        else:
            # Strip inline comments only when separated from value by whitespace.
            val = re.split(r'\s+#', val, maxsplit=1)[0].strip()
        values[key] = val
    return values


def parse_port(value, default=8080):
    if value is None or str(value).strip() == '':
        return default
    if isinstance(value, bool):
        raise ValueError(f'Geçersiz port numarası: {value}.')
    try:
        port = int(str(value).strip())
    except ValueError as exc:
        raise ValueError(f'Geçersiz port numarası: {value}.') from exc
    if not 1 <= port <= 65535:
        raise ValueError(f'Port numarası 1–65535 arasında olmalı (girilen: {port}).')
    return port


def parse_bool(value, default=False):
    if value is None or str(value).strip() == '':
        return default
    if isinstance(value, bool):
        return value
    norm = str(value).strip().lower()
    if norm in ('1', 'true', 'yes', 'on'):
        return True
    if norm in ('0', 'false', 'no', 'off'):
        return False
    raise ValueError(f'Geçersiz mantıksal değer: {value}.')


def resolve_server_config(argv=None, root=ROOT, environ=None):
    base = Path(root)
    env_map = os.environ if environ is None else environ
    parser = argparse.ArgumentParser(description='OkulPano · Yerel okul panosu')
    parser.add_argument('--env-file', default=None,
                        help='Sunucu ayarlarını içeren .env dosya yolu (varsayılan: .env).')
    parser.add_argument('--host', default=None,
                        help='Dinleme adresi. 0.0.0.0 ile yerel ağdaki cihazlar bağlanabilir (varsayılan: 0.0.0.0).')
    parser.add_argument('--port', type=int, default=None,
                        help='HTTP sunucu portu (varsayılan: 8080).')
    parser.add_argument('--data-dir', default=None,
                        help='Veritabanı ve medya klasörü (varsayılan: data).')
    parser.add_argument('--set-password', action='store_true', help='Yönetici şifresini terminalden oluştur / sıfırla')
    parser.add_argument('--reset-setup', action='store_true', help='İlk kurulum sihirbazını yeniden açmak için yönetici şifresini sıfırla')
    parser.add_argument('--reset-data', action='store_true', help='--reset-setup ile birlikte pano verilerini de varsayılana döndürür')
    parser.add_argument('--no-update-check', action='store_true', help='Açılışta otomatik güncelleme denetimini kapatır')
    args = parser.parse_args(argv)

    if args.env_file is not None:
        env_path = Path(args.env_file)
        if not env_path.is_absolute():
            env_path = base / env_path
        if not env_path.is_file():
            raise SystemExit(f'.env dosyası bulunamadı: {env_path}')
    else:
        env_path = base / '.env'

    dotenv = load_env_file(env_path)

    def pick(*keys):
        for source in (env_map, dotenv):
            for k in keys:
                val = source.get(k)
                if val is not None and str(val).strip() != '':
                    return str(val).strip()
        return None

    host = (args.host if args.host is not None else pick('OKULPANO_HOST', 'HOST')) or '0.0.0.0'
    host = str(host).strip() or '0.0.0.0'
    port = parse_port(args.port if args.port is not None else pick('OKULPANO_PORT', 'PORT'), default=8080)
    raw_data_dir = args.data_dir if args.data_dir is not None else (pick('OKULPANO_DATA_DIR', 'DATA_DIR') or 'data')
    data_path = Path(raw_data_dir)
    if not data_path.is_absolute():
        data_path = base / data_path
    no_update_check = True if args.no_update_check else parse_bool(
        pick('OKULPANO_NO_UPDATE_CHECK', 'NO_UPDATE_CHECK'), default=False
    )
    update_repo = pick('OKULPANO_UPDATE_REPO', 'UPDATE_REPO') or ''
    update_branch = pick('OKULPANO_UPDATE_BRANCH', 'UPDATE_BRANCH') or ''

    return {
        'args': args,
        'host': host,
        'port': port,
        'data_dir': str(data_path),
        'no_update_check': no_update_check,
        'update_repo': update_repo,
        'update_branch': update_branch,
        'env_file': str(env_path),
    }


def main(argv=None):
    try:
        cfg = resolve_server_config(argv)
    except ValueError as exc:
        raise SystemExit(f'Yapılandırma hatası: {exc}') from exc
    args = cfg['args']
    if args.reset_data and not args.reset_setup:
        raise SystemExit('--reset-data yalnızca --reset-setup ile birlikte kullanılabilir.')
    store = Store(cfg['data_dir'], ROOT / 'seed.json')
    if args.reset_setup:
        store.reset_setup(reset_data=args.reset_data, seed_path=ROOT / 'seed.json')
        if args.reset_data:
            print('İlk kurulum ve pano verileri sıfırlandı. Sunucuyu başlatıp /admin açın.')
        else:
            print('İlk kurulum sıfırlandı (mevcut pano verileri korundu). Sunucuyu başlatıp /admin açın.')
        return
    if args.set_password:
        password = getpass.getpass('Yeni yönetici şifresi (en az 6 karakter): ')
        if password != getpass.getpass('Şifreyi tekrar girin: '):
            raise SystemExit('Şifreler eşleşmiyor.')
        store.set_password(password)
        print('Yönetici şifresi kaydedildi. Tüm eski oturumlar kapatıldı.')
        return
    try:
        updater = Updater(
            ROOT, store,
            default_repo=cfg['update_repo'] or None,
            default_branch=cfg['update_branch'] or None,
        )
    except ValueError as exc:
        raise SystemExit(f'Yapılandırma hatası: {exc}') from exc
    server = Server((cfg['host'], cfg['port']), store, updater=updater)
    port = cfg['port']
    print(f'OkulPano hazır. Yönetim: http://localhost:{port}/admin · TV: /display', flush=True)
    if cfg['host'] == '0.0.0.0':
        ips = local_ipv4_addresses()
        if ips:
            for ip in ips:
                print(f'Yerel ağ erişimi: http://{ip}:{port}/admin · TV: http://{ip}:{port}/display', flush=True)
        else:
            print(f'Ağdan erişim açık. http://PI_IP_ADRESI:{port}/admin veya /display', flush=True)
    if not store.configured():
        print('İlk kurulum sihirbazı için tarayıcıdan /admin adresini açın.', flush=True)
    if not cfg['no_update_check']:
        def _startup_update_check():
            time.sleep(2)
            try:
                server.updater.check(background=True)
            except Exception:
                pass
        threading.Thread(target=_startup_update_check, daemon=True).start()
    try:
        server.serve_forever(poll_interval=0.5)
    except KeyboardInterrupt:
        print('\nOkulPano durduruluyor.', flush=True)
    finally:
        server.server_close()
    if server.restart_requested:
        print('OkulPano güncelleme sonrası yeniden başlatılıyor…', flush=True)
        sys.stdout.flush()
        sys.stderr.flush()
        cmd = [sys.executable, str(ROOT / 'server.py'), *sys.argv[1:]]
        if os.name == 'nt':
            subprocess.Popen(cmd, cwd=str(ROOT), close_fds=True)
        else:
            os.execv(sys.executable, cmd)


if __name__ == '__main__':
    main()
