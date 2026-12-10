"""GitHub-backed, user-confirmed self-updater for OkulPano (stdlib only)."""
import datetime as dt
import io
import json
import os
import re
import shutil
import stat
import subprocess
import tempfile
import threading
import urllib.error
import urllib.request
import zipfile
from pathlib import Path, PurePosixPath

DEFAULT_REPO = 'Refedev/okulpano'
DEFAULT_BRANCH = 'main'
REPO_RE = re.compile(r'^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+\Z')
BRANCH_RE = re.compile(r'^[A-Za-z0-9_./-]{1,120}\Z')
SHA_RE = re.compile(r'^[0-9a-fA-F]{7,40}\Z')
SKIP_TOP_NAMES = {'.git', 'data', '.env', '__pycache__', '.venv', 'venv', 'node_modules'}
REQUIRED_FILES = (
    'server.py',
    'storage.py',
    'importers.py',
    'updater.py',
    'dist/index.html',
    'dist/app.js',
)
MAX_ARCHIVE_BYTES = 50 * 1024 * 1024


class UpdateBusy(Exception):
    pass


def parse_github_repo(value):
    if not isinstance(value, str):
        raise ValueError('Geçerli bir GitHub deposu girin (örn. Refedev/okulpano).')
    raw = value.strip().rstrip('/')
    if raw.endswith('.git'):
        raw = raw[:-4]
    if raw.startswith('https://github.com/'):
        raw = raw[len('https://github.com/'):]
    elif raw.startswith('http://github.com/'):
        raw = raw[len('http://github.com/'):]
    elif raw.startswith('git@github.com:'):
        raw = raw[len('git@github.com:'):]
    elif raw.startswith('ssh://git@github.com/'):
        raw = raw[len('ssh://git@github.com/'):]
    raw = raw.strip('/')
    if not REPO_RE.fullmatch(raw) or '..' in raw:
        raise ValueError('Geçerli bir GitHub deposu girin (örn. Refedev/okulpano).')
    owner, name = raw.split('/', 1)
    if owner in ('.', '..') or name in ('.', '..'):
        raise ValueError('Geçerli bir GitHub deposu girin (örn. Refedev/okulpano).')
    return raw


def validate_branch(value):
    if not isinstance(value, str):
        raise ValueError('Geçersiz dal (branch) adı.')
    branch = value.strip()
    if not branch or not BRANCH_RE.fullmatch(branch) or '..' in branch or branch.startswith('/') or branch.endswith('/'):
        raise ValueError('Geçersiz dal (branch) adı.')
    return branch


def detect_git_origin_repo(root):
    cfg = Path(root) / '.git' / 'config'
    if not cfg.is_file():
        return None
    try:
        lines = cfg.read_text(encoding='utf-8', errors='replace').splitlines()
    except OSError:
        return None
    in_origin = False
    for line in lines:
        stripped = line.strip()
        if stripped.startswith('['):
            in_origin = stripped.lower() == '[remote "origin"]'
            continue
        if in_origin and stripped.lower().startswith('url'):
            parts = stripped.split('=', 1)
            if len(parts) == 2:
                try:
                    return parse_github_repo(parts[1].strip())
                except ValueError:
                    return None
    return None


def read_git_head(root):
    git_dir = Path(root) / '.git'
    head_file = git_dir / 'HEAD'
    if not head_file.is_file():
        return ''
    try:
        head = head_file.read_text(encoding='utf-8', errors='replace').strip()
    except OSError:
        return ''
    if re.fullmatch(r'[0-9a-fA-F]{40}', head):
        return head.lower()
    if head.startswith('ref:'):
        ref = head[4:].strip()
        ref_file = git_dir / ref
        if ref_file.is_file():
            try:
                sha = ref_file.read_text(encoding='utf-8', errors='replace').strip()
                if re.fullmatch(r'[0-9a-fA-F]{40}', sha):
                    return sha.lower()
            except OSError:
                return ''
        packed = git_dir / 'packed-refs'
        if packed.is_file():
            try:
                for line in packed.read_text(encoding='utf-8', errors='replace').splitlines():
                    if not line or line.startswith('#') or line.startswith('^'):
                        continue
                    parts = line.split()
                    if len(parts) >= 2 and parts[1] == ref and re.fullmatch(r'[0-9a-fA-F]{40}', parts[0]):
                        return parts[0].lower()
            except OSError:
                return ''
    return ''


def read_package_version(root):
    pkg = Path(root) / 'package.json'
    if not pkg.is_file():
        return '1.0.0'
    try:
        data = json.loads(pkg.read_text(encoding='utf-8'))
        v = str(data.get('version', '')).strip()
        return v or '1.0.0'
    except (OSError, json.JSONDecodeError):
        return '1.0.0'


def verify_python_syntax(directory):
    base = Path(directory)
    for py_file in base.rglob('*.py'):
        rel = py_file.relative_to(base)
        if rel.parts and rel.parts[0] in SKIP_TOP_NAMES:
            continue
        try:
            src = py_file.read_text(encoding='utf-8')
            compile(src, str(rel), 'exec')
        except (OSError, SyntaxError, UnicodeDecodeError) as exc:
            raise RuntimeError(f'İndirilen sürümde geçersiz Python dosyası ({rel}): {exc}') from exc


class Updater:
    def __init__(self, root, store, opener=None, timeout=10, default_repo=None, default_branch=None):
        self.root = Path(root).resolve()
        self.store = store
        self.opener = opener or urllib.request.urlopen
        self.timeout = timeout
        self._default_repo = parse_github_repo(default_repo) if default_repo else ''
        self._default_branch = validate_branch(default_branch) if default_branch else ''
        self._lock = threading.Lock()
        self._etag = ''
        self._etag_key = ('', '')
        self._state = self._load_initial_state()

    def _default_state(self):
        return {
            'remoteCommit': '',
            'remoteShort': '',
            'remoteMessage': '',
            'remoteDetails': '',
            'remoteDate': '',
            'remoteAuthor': '',
            'remoteUrl': '',
            'aheadBy': None,
            'commits': [],
            'updateAvailable': False,
            'state': 'idle',
            'checkedAt': '',
            'checkedCommit': '',
            'error': '',
        }

    def _load_initial_state(self):
        state = self._default_state()
        raw = self.store.get('update_last_check')
        if raw:
            try:
                saved = json.loads(raw)
                if isinstance(saved, dict):
                    state.update({k: saved[k] for k in state if k in saved})
            except json.JSONDecodeError:
                pass
        if state.get('state') in ('checking', 'applying', 'restarting'):
            state['state'] = 'idle'
        cur = self.current_commit()
        if cur and state.get('remoteCommit') and (cur == state['remoteCommit'] or cur.startswith(state['remoteCommit'])):
            state['updateAvailable'] = False
            state['aheadBy'] = 0
            state['commits'] = []
            if state['state'] == 'available':
                state['state'] = 'up_to_date'
        return state

    def _save_state(self):
        payload = {k: v for k, v in self._state.items()}
        self.store.set('update_last_check', json.dumps(payload, ensure_ascii=False))

    def get_config(self):
        raw = self.store.get('update_config')
        if raw:
            try:
                cfg = json.loads(raw)
                if isinstance(cfg, dict):
                    return {
                        'repo': parse_github_repo(cfg.get('repo', DEFAULT_REPO)),
                        'branch': validate_branch(cfg.get('branch', DEFAULT_BRANCH)),
                    }
            except (json.JSONDecodeError, ValueError):
                pass
        return {
            'repo': self._default_repo or detect_git_origin_repo(self.root) or DEFAULT_REPO,
            'branch': self._default_branch or DEFAULT_BRANCH,
        }

    def set_config(self, repo, branch):
        clean_repo = parse_github_repo(repo)
        clean_branch = validate_branch(branch)
        with self._lock:
            if self._state.get('state') in ('applying', 'restarting'):
                raise UpdateBusy('Güncelleme uygulanırken ayar değiştirilemez.')
            self.store.set('update_config', json.dumps({'repo': clean_repo, 'branch': clean_branch}, ensure_ascii=False))
            self._etag = ''
            self._etag_key = ('', '')
            self._state = self._default_state()
            self._save_state()
        return self.status()

    def current_commit(self):
        return read_git_head(self.root) or (self.store.get('installed_commit') or '')

    def is_writable(self):
        if not os.access(self.root, os.W_OK):
            return False
        srv = self.root / 'server.py'
        return not srv.exists() or os.access(srv, os.W_OK)

    def detect_mode(self, repo):
        if (self.root / '.git').is_dir() and shutil.which('git'):
            origin = detect_git_origin_repo(self.root)
            if origin and origin.lower() == repo.lower():
                return 'git'
        return 'zip'

    def status(self):
        cfg = self.get_config()
        cur = self.current_commit()
        with self._lock:
            st = dict(self._state)
            st['commits'] = list(st.get('commits') or [])
        return {
            'repo': cfg['repo'],
            'branch': cfg['branch'],
            'version': read_package_version(self.root),
            'currentCommit': cur,
            'currentShort': cur[:7] if cur else '',
            'remoteCommit': st['remoteCommit'],
            'remoteShort': st['remoteShort'],
            'remoteMessage': st['remoteMessage'],
            'remoteDetails': st['remoteDetails'],
            'remoteDate': st['remoteDate'],
            'remoteAuthor': st['remoteAuthor'],
            'remoteUrl': st['remoteUrl'],
            'aheadBy': st['aheadBy'],
            'commits': st['commits'],
            'updateAvailable': bool(st['updateAvailable']),
            'state': st['state'],
            'checkedAt': st['checkedAt'],
            'error': st['error'],
            'writable': self.is_writable(),
            'dirty': self.has_local_changes(),
            'mode': self.detect_mode(cfg['repo']),
            'lastAppliedAt': self.store.get('update_applied_at') or '',
        }

    def _fetch_json(self, url, etag=''):
        headers = {
            'User-Agent': 'OkulPano-Updater/1.0',
            'Accept': 'application/vnd.github+json',
        }
        if etag:
            headers['If-None-Match'] = etag
        req = urllib.request.Request(url, headers=headers)
        try:
            with self.opener(req, timeout=self.timeout) as resp:
                code = getattr(resp, 'status', 200)
                resp_headers = getattr(resp, 'headers', {}) or {}
                new_etag = resp_headers.get('ETag', '') if hasattr(resp_headers, 'get') else ''
                body = json.loads(resp.read().decode('utf-8'))
                return code, body, new_etag
        except urllib.error.HTTPError as exc:
            code = exc.code
            headers = exc.headers
            exc.close()
            if code == 304:
                return 304, None, etag
            if code == 404:
                raise RuntimeError('GitHub deposu veya dalı bulunamadı. Depo adını ve açık (public) olduğunu kontrol edin.') from exc
            if code == 403 and headers and headers.get('X-RateLimit-Remaining') == '0':
                raise RuntimeError('GitHub API istek sınırına ulaşıldı. Bir süre sonra tekrar deneyin.') from exc
            raise RuntimeError(f'GitHub yanıt hatası (HTTP {code}).') from exc
        except (urllib.error.URLError, TimeoutError, OSError) as exc:
            raise ConnectionError('İnternet bağlantısı yok veya GitHub’a ulaşılamadı.') from exc
        except (json.JSONDecodeError, UnicodeDecodeError) as exc:
            raise RuntimeError('GitHub yanıtı okunamadı.') from exc

    def check(self, background=False):
        with self._lock:
            if self._state.get('state') in ('checking', 'applying', 'restarting'):
                return self.status()
            self._state['state'] = 'checking'
            self._state['error'] = ''
            cfg = self.get_config()
            key = (cfg['repo'], cfg['branch'])
            etag = self._etag if self._etag_key == key else ''

        now_iso = dt.datetime.now(dt.timezone.utc).isoformat()
        cur = self.current_commit()
        url = f"https://api.github.com/repos/{cfg['repo']}/commits/{cfg['branch']}"

        try:
            code, data, new_etag = self._fetch_json(url, etag=etag)
            if code == 304:
                with self._lock:
                    remote_sha = self._state.get('remoteCommit', '')
                    same = bool(cur and remote_sha and (cur == remote_sha or cur.startswith(remote_sha) or remote_sha.startswith(cur)))
                    already_ahead = bool(cur and self._state.get('checkedCommit') == cur and self._state.get('aheadBy') == 0)
                    available = bool(remote_sha) and not same and not already_ahead
                    self._state['updateAvailable'] = available
                    self._state['state'] = 'available' if available else ('up_to_date' if remote_sha else 'idle')
                    self._state['checkedAt'] = now_iso
                    self._state['checkedCommit'] = cur
                    self._state['error'] = ''
                    self._save_state()
                return self.status()

            remote_sha = str(data.get('sha', '')).strip().lower()
            if not SHA_RE.fullmatch(remote_sha):
                raise RuntimeError('GitHub yanıtında geçerli sürüm kimliği bulunamadı.')
            commit_obj = data.get('commit') or {}
            full_msg = str(commit_obj.get('message') or '').strip()
            first_line = full_msg.splitlines()[0].strip() if full_msg else 'Yeni sürüm'
            committer = commit_obj.get('committer') or commit_obj.get('author') or {}
            author_obj = commit_obj.get('author') or {}
            remote_date = str(committer.get('date') or '')
            remote_author = str(author_obj.get('name') or '')
            remote_url = str(data.get('html_url') or '')

            same = bool(cur and (cur == remote_sha or cur.startswith(remote_sha) or remote_sha.startswith(cur)))
            available = not same
            ahead_by = 0 if same else None
            commits = []

            if cur and not same:
                cmp_url = f"https://api.github.com/repos/{cfg['repo']}/compare/{cur}...{remote_sha}"
                try:
                    _, cmp_data, _ = self._fetch_json(cmp_url)
                    status_str = cmp_data.get('status')
                    cmp_ahead = cmp_data.get('ahead_by')
                    if status_str in ('behind', 'identical') or cmp_ahead == 0:
                        available = False
                        ahead_by = 0
                    else:
                        if isinstance(cmp_ahead, int):
                            ahead_by = cmp_ahead
                        if cmp_data.get('html_url'):
                            remote_url = str(cmp_data['html_url'])
                        raw_commits = cmp_data.get('commits') or []
                        for item in reversed(raw_commits[-5:]):
                            csha = str(item.get('sha', ''))[:7]
                            cinfo = item.get('commit') or {}
                            cmsg = str(cinfo.get('message') or '').strip().splitlines()[0] if cinfo.get('message') else ''
                            cdate = str((cinfo.get('committer') or cinfo.get('author') or {}).get('date') or '')
                            if csha:
                                commits.append({'sha': csha, 'message': cmsg[:140], 'date': cdate})
                except Exception:
                    pass

            with self._lock:
                self._etag = new_etag
                self._etag_key = key
                self._state.update({
                    'remoteCommit': remote_sha,
                    'remoteShort': remote_sha[:7],
                    'remoteMessage': first_line[:160],
                    'remoteDetails': full_msg[:600],
                    'remoteDate': remote_date,
                    'remoteAuthor': remote_author[:80],
                    'remoteUrl': remote_url,
                    'aheadBy': ahead_by,
                    'commits': commits,
                    'updateAvailable': available,
                    'state': 'available' if available else 'up_to_date',
                    'checkedAt': now_iso,
                    'checkedCommit': cur,
                    'error': '',
                })
                self._save_state()
        except ConnectionError as exc:
            with self._lock:
                self._state['state'] = 'offline'
                self._state['error'] = str(exc)
                self._state['checkedAt'] = now_iso
                self._save_state()
        except Exception as exc:
            with self._lock:
                self._state['state'] = 'error'
                self._state['error'] = str(exc)
                self._state['checkedAt'] = now_iso
                self._save_state()
        return self.status()

    def _git(self, *args):
        return subprocess.run(
            ['git', '-c', f'safe.directory={self.root}', *args],
            cwd=str(self.root),
            capture_output=True,
            text=True,
            timeout=60,
        )

    def _protected_git_excludes(self):
        excludes = ['data', 'data/', '.env', '__pycache__', '__pycache__/', '.venv', '.venv/', 'venv', 'venv/', 'node_modules', 'node_modules/']
        try:
            store_dir = Path(self.store.directory).resolve()
            if store_dir != self.root and store_dir.is_relative_to(self.root):
                rel = store_dir.relative_to(self.root).as_posix().strip('/')
                if rel:
                    for item in (rel, f'{rel}/'):
                        if item not in excludes:
                            excludes.append(item)
        except Exception:
            pass
        return excludes

    def _dirty_paths(self):
        st = self._git('status', '--porcelain')
        if st.returncode != 0:
            raise RuntimeError('Git depo durumu okunamadı.')
        protected_bases = {ex.rstrip('/') for ex in self._protected_git_excludes()}
        dirty = []
        for line in st.stdout.splitlines():
            if len(line) < 4:
                continue
            raw = line[3:]
            candidates = [p.strip().strip('"') for p in raw.split(' -> ', 1)] if ' -> ' in raw else [raw.strip().strip('"')]
            if any(p for p in candidates if p and not any(p == base or p.startswith(base + '/') for base in protected_bases)):
                dirty.append(candidates[-1])
        return dirty

    def has_local_changes(self):
        cfg = self.get_config()
        if self.detect_mode(cfg['repo']) != 'git':
            return False
        try:
            return bool(self._dirty_paths())
        except Exception:
            return False

    def _apply_git(self, branch, target_sha, force=False):
        if not force and self._dirty_paths():
            raise RuntimeError('Klasörde kaydedilmemiş yerel değişiklikler var. Güncellemeden önce temizleyin veya "Zorla güncelle" seçeneğini kullanın.')
        prev_sha = read_git_head(self.root)
        fetch = self._git('fetch', '--quiet', 'origin', branch)
        if fetch.returncode != 0:
            detail = (fetch.stderr or fetch.stdout or '').strip()
            raise RuntimeError('GitHub’dan yeni sürüm çekilemedi.' + (f' ({detail[:140]})' if detail else ''))
        if force:
            chk = self._git('rev-parse', '--verify', f'{target_sha}^{{commit}}')
            reset_target = target_sha if chk.returncode == 0 else 'FETCH_HEAD'
            clean_args = ['clean', '-fd']
            for ex in self._protected_git_excludes():
                clean_args.extend(['-e', ex])
            clean_res = self._git(*clean_args)
            if clean_res.returncode != 0:
                detail = (clean_res.stderr or clean_res.stdout or '').strip()
                raise RuntimeError('Yerel fazla dosyalar temizlenemedi.' + (f' ({detail[:140]})' if detail else ''))
            reset_res = self._git('reset', '--hard', reset_target)
            if reset_res.returncode != 0:
                detail = (reset_res.stderr or reset_res.stdout or '').strip()
                raise RuntimeError('Zorla güncelleme uygulanamadı.' + (f' ({detail[:140]})' if detail else ''))
        else:
            merge = self._git('merge', '--ff-only', target_sha)
            if merge.returncode != 0:
                raise RuntimeError('Git geçmişi doğrudan güncellenemedi (fast-forward değil). "Zorla güncelle" seçeneğini kullanabilirsiniz.')
        try:
            for req_rel in REQUIRED_FILES:
                if not (self.root / req_rel).is_file():
                    raise RuntimeError(f'Yeni sürümde gerekli dosya eksik: {req_rel}')
            verify_python_syntax(self.root)
        except Exception:
            if prev_sha:
                self._git('reset', '--hard', prev_sha)
            raise
        return read_git_head(self.root) or target_sha

    def _apply_zip(self, repo, target_sha):
        zip_url = f'https://codeload.github.com/{repo}/zip/{target_sha}'
        req = urllib.request.Request(zip_url, headers={'User-Agent': 'OkulPano-Updater/1.0'})
        try:
            with self.opener(req, timeout=max(self.timeout, 30)) as resp:
                archive_bytes = resp.read(MAX_ARCHIVE_BYTES + 1)
        except urllib.error.HTTPError as exc:
            raise RuntimeError(f'Güncelleme paketi indirilemedi (HTTP {exc.code}).') from exc
        except (urllib.error.URLError, TimeoutError, OSError) as exc:
            raise RuntimeError('İnternet bağlantısı yok veya paket indirilemedi.') from exc
        if len(archive_bytes) > MAX_ARCHIVE_BYTES:
            raise RuntimeError('Güncelleme paketi izin verilen boyut sınırını aşıyor.')

        protected_dir = self.store.directory.resolve()
        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            try:
                with zipfile.ZipFile(io.BytesIO(archive_bytes)) as zf:
                    for info in zf.infolist():
                        mode_bits = (info.external_attr >> 16) & 0o170000
                        if mode_bits == stat.S_IFLNK:
                            raise RuntimeError('Güncelleme paketinde desteklenmeyen bağlantı dosyası var.')
                        posix_name = PurePosixPath(info.filename)
                        if not info.filename or info.filename.startswith('/') or '\\' in info.filename or ':' in info.filename or '..' in posix_name.parts:
                            raise RuntimeError('Güncelleme paketinde geçersiz dosya yolu.')
                    zf.extractall(tmp_path)
            except zipfile.BadZipFile as exc:
                raise RuntimeError('İndirilen güncelleme arşivi bozuk.') from exc

            roots = [p for p in tmp_path.iterdir() if p.is_dir()]
            if len(roots) != 1:
                raise RuntimeError('Güncelleme arşivi beklenmeyen klasör yapısına sahip.')
            src_root = roots[0]

            for req_rel in REQUIRED_FILES:
                if not (src_root / req_rel).is_file():
                    raise RuntimeError(f'Yeni sürümde gerekli dosya eksik: {req_rel}')
            verify_python_syntax(src_root)

            backups = {}
            created = []
            try:
                for src_file in src_root.rglob('*'):
                    if src_file.is_symlink() or not src_file.is_file():
                        continue
                    rel = src_file.relative_to(src_root)
                    if not rel.parts or rel.parts[0] in SKIP_TOP_NAMES:
                        continue
                    dest = (self.root / rel).resolve()
                    if not dest.is_relative_to(self.root):
                        raise RuntimeError('Geçersiz hedef dosya yolu.')
                    if dest == protected_dir or dest.is_relative_to(protected_dir):
                        continue
                    if dest.exists():
                        backups[dest] = dest.read_bytes()
                    else:
                        created.append(dest)
                    dest.parent.mkdir(parents=True, exist_ok=True)
                    shutil.copyfile(src_file, dest)
                    if os.name != 'nt' and dest.suffix == '.sh' and rel.parts[0] == 'deploy':
                        dest.chmod(0o755)
            except OSError as exc:
                for path, content in backups.items():
                    try:
                        path.write_bytes(content)
                    except OSError:
                        pass
                for path in reversed(created):
                    try:
                        if path.exists():
                            path.unlink()
                    except OSError:
                        pass
                raise RuntimeError(f'Dosyalar güncellenemedi: {exc}') from exc

        return target_sha

    def apply(self, target_sha='', on_before_restart=None, force=False):
        force = bool(force)
        with self._lock:
            if self._state.get('state') in ('applying', 'restarting'):
                raise UpdateBusy('Güncelleme zaten devam ediyor.')
            self._state['state'] = 'applying'
            self._state['error'] = ''
            cfg = self.get_config()
            cached_sha = self._state.get('remoteCommit', '')

        try:
            if not self.is_writable():
                raise RuntimeError('Uygulama klasörüne yazma izni yok. Raspberry Pi’de bash deploy/install.sh komutunu tekrar çalıştırın.')

            sha = str(target_sha or '').strip().lower()
            if not sha and not force:
                sha = cached_sha
            if not sha:
                code, data, _ = self._fetch_json(f"https://api.github.com/repos/{cfg['repo']}/commits/{cfg['branch']}")
                if code == 200 and data:
                    sha = str(data.get('sha', '')).strip().lower()
            if not SHA_RE.fullmatch(sha):
                raise ValueError('Geçerli bir hedef sürüm bulunamadı. Önce güncellemeleri denetleyin.')

            cur = self.current_commit()
            if not force and cur and (cur == sha or cur.startswith(sha) or sha.startswith(cur)):
                raise ValueError('Yazılım zaten bu sürümde güncel.')

            mode = self.detect_mode(cfg['repo'])
            installed_sha = self._apply_git(cfg['branch'], sha, force=force) if mode == 'git' else self._apply_zip(cfg['repo'], sha)

            now_iso = dt.datetime.now(dt.timezone.utc).isoformat()
            self.store.set('installed_commit', installed_sha)
            self.store.set('update_applied_at', now_iso)
            with self._lock:
                self._etag = ''
                self._state.update({
                    'remoteCommit': installed_sha,
                    'remoteShort': installed_sha[:7],
                    'aheadBy': 0,
                    'commits': [],
                    'updateAvailable': False,
                    'state': 'restarting',
                    'checkedAt': now_iso,
                    'checkedCommit': installed_sha,
                    'error': '',
                })
                self._save_state()

            if callable(on_before_restart):
                on_before_restart()

            return {
                'ok': True,
                'restarting': True,
                'forced': force,
                'commit': installed_sha[:7],
                'mode': mode,
                'status': self.status(),
            }
        except Exception as exc:
            with self._lock:
                self._state['state'] = 'error'
                self._state['error'] = str(exc)
                self._save_state()
            raise
