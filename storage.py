"""SQLite repository; mutations use transactions and optimistic revisions."""
import contextlib
import datetime as dt
import hashlib
import json
import secrets
import sqlite3
import time
from pathlib import Path


class Conflict(Exception):
    pass


def password_hash(password, salt=None):
    salt = salt or secrets.token_hex(16)
    digest = hashlib.scrypt(password.encode(), salt=bytes.fromhex(salt), n=16384, r=8, p=1).hex()
    return salt + ':' + digest


def verify_password(password, stored):
    if not stored:
        return False
    salt = stored.split(':', 1)[0]
    return secrets.compare_digest(password_hash(password, salt), stored)


class Store:
    def __init__(self, directory, seed_path):
        self.directory = Path(directory)
        self.directory.mkdir(parents=True, exist_ok=True)
        self.directory.chmod(0o700)
        self.media = self.directory / 'media'
        self.media.mkdir(parents=True, exist_ok=True)
        self.path = self.directory / 'okulpano.sqlite3'
        with self.connection() as db:
            db.executescript('''
                PRAGMA journal_mode=WAL;
                CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
                CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, csrf TEXT NOT NULL, expires REAL NOT NULL);
            ''')
            if not db.execute("SELECT 1 FROM meta WHERE key='draft'").fetchone():
                state = Path(seed_path).read_text(encoding='utf-8')
                db.executemany('INSERT INTO meta(key,value) VALUES(?,?)', [('draft', state), ('published', state), ('revision', '0'), ('published_revision', '0')])
        self.path.chmod(0o600)

    @contextlib.contextmanager
    def connection(self):
        db = sqlite3.connect(self.path, timeout=10)
        try:
            with db:
                yield db
        finally:
            db.close()

    def get(self, key, default=None):
        with self.connection() as db:
            row = db.execute('SELECT value FROM meta WHERE key=?', (key,)).fetchone()
            return row[0] if row else default

    def set(self, key, value):
        with self.connection() as db:
            db.execute(
                'INSERT INTO meta(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',
                (key, str(value)),
            )

    def configured(self):
        return bool(self.get('password'))

    def set_password(self, password, initial=False):
        if not isinstance(password, str) or not 6 <= len(password) <= 256:
            raise ValueError('Şifre 6–256 karakter olmalı.')
        hashed = password_hash(password)
        with self.connection() as db:
            db.execute('BEGIN IMMEDIATE')
            if initial and db.execute("SELECT 1 FROM meta WHERE key='password'").fetchone():
                raise Conflict('Yönetici zaten oluşturulmuş.')
            db.execute("INSERT INTO meta VALUES('password',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", (hashed,))
            if initial:
                db.execute("INSERT INTO meta VALUES('setup_done','1') ON CONFLICT(key) DO UPDATE SET value='1'")
            db.execute('DELETE FROM sessions')

    def complete_setup(self, password, new_state=None, publish=False):
        if not isinstance(password, str) or not 6 <= len(password) <= 256:
            raise ValueError('Şifre 6–256 karakter olmalı.')
        hashed = password_hash(password)
        with self.connection() as db:
            db.execute('BEGIN IMMEDIATE')
            if db.execute("SELECT 1 FROM meta WHERE key='password'").fetchone():
                raise Conflict('Yönetici zaten oluşturulmuş.')
            db.execute("INSERT INTO meta VALUES('password',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", (hashed,))
            db.execute("INSERT INTO meta VALUES('setup_done','1') ON CONFLICT(key) DO UPDATE SET value='1'")
            db.execute('DELETE FROM sessions')
            if new_state is not None:
                state_to_save = dict(new_state)
                current = int(db.execute("SELECT value FROM meta WHERE key='revision'").fetchone()[0])
                next_rev = current + 1
                if publish:
                    state_to_save['publishedAt'] = dt.datetime.now(dt.timezone.utc).isoformat()
                    content = json.dumps(state_to_save, ensure_ascii=False)
                    db.execute("UPDATE meta SET value=? WHERE key IN ('draft','published')", (content,))
                    db.execute("UPDATE meta SET value=? WHERE key IN ('revision','published_revision')", (str(next_rev),))
                else:
                    content = json.dumps(state_to_save, ensure_ascii=False)
                    db.execute("UPDATE meta SET value=? WHERE key='draft'", (content,))
                    db.execute("UPDATE meta SET value=? WHERE key='revision'", (str(next_rev),))

    def reset_setup(self, reset_data=False, seed_path=None):
        with self.connection() as db:
            db.execute('BEGIN IMMEDIATE')
            db.execute("DELETE FROM meta WHERE key IN ('password','setup_done')")
            db.execute('DELETE FROM sessions')
            if reset_data:
                if not seed_path:
                    raise ValueError('Varsayılan veri dosyası bulunamadı.')
                state = Path(seed_path).read_text(encoding='utf-8')
                db.executemany(
                    'INSERT INTO meta(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',
                    [('draft', state), ('published', state), ('revision', '0'), ('published_revision', '0')],
                )

    def check_password(self, password):
        return isinstance(password, str) and len(password) <= 256 and verify_password(password, self.get('password'))

    def create_session(self):
        token, csrf = secrets.token_urlsafe(32), secrets.token_urlsafe(24)
        with self.connection() as db:
            db.execute('DELETE FROM sessions WHERE expires < ?', (time.time(),))
            db.execute('INSERT INTO sessions VALUES(?,?,?)', (hashlib.sha256(token.encode()).hexdigest(), csrf, time.time() + 12 * 3600))
        return token, csrf

    def session(self, token):
        with self.connection() as db:
            row = db.execute('SELECT csrf FROM sessions WHERE token=? AND expires>?', (hashlib.sha256(token.encode()).hexdigest(), time.time())).fetchone()
            return row[0] if row else None

    def logout(self, token):
        with self.connection() as db:
            db.execute('DELETE FROM sessions WHERE token=?', (hashlib.sha256(token.encode()).hexdigest(),))

    def state(self, published=False):
        with self.connection() as db:
            db.execute('BEGIN')
            key, rev = ('published', 'published_revision') if published else ('draft', 'revision')
            content = db.execute('SELECT value FROM meta WHERE key=?', (key,)).fetchone()[0]
            revision = int(db.execute('SELECT value FROM meta WHERE key=?', (rev,)).fetchone()[0])
            return {'state': json.loads(content), 'revision': revision}

    def save(self, state, revision):
        with self.connection() as db:
            db.execute('BEGIN IMMEDIATE')
            current = int(db.execute("SELECT value FROM meta WHERE key='revision'").fetchone()[0])
            if revision != current:
                raise Conflict('Başka bir yönetici değişiklik yaptı. Yedek alıp sayfayı yenileyin.')
            db.execute("UPDATE meta SET value=? WHERE key='draft'", (json.dumps(state, ensure_ascii=False),))
            db.execute("UPDATE meta SET value=? WHERE key='revision'", (str(current + 1),))
            return current + 1

    def publish(self, revision):
        stamp = dt.datetime.now(dt.timezone.utc).isoformat()
        with self.connection() as db:
            db.execute('BEGIN IMMEDIATE')
            current = int(db.execute("SELECT value FROM meta WHERE key='revision'").fetchone()[0])
            if revision != current:
                raise Conflict('Taslak değişti. Sayfayı yenileyip yeniden yayınlayın.')
            state = json.loads(db.execute("SELECT value FROM meta WHERE key='draft'").fetchone()[0])
            state['publishedAt'] = stamp
            content = json.dumps(state, ensure_ascii=False)
            db.execute("UPDATE meta SET value=? WHERE key IN ('published','draft')", (content,))
            db.execute("UPDATE meta SET value=? WHERE key='published_revision'", (str(current),))
        return stamp
