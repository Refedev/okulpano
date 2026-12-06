#!/usr/bin/env bash
# Run as the regular Raspberry Pi desktop user: bash deploy/install.sh
set -euo pipefail
if [[ $EUID -eq 0 ]]; then
    echo 'Bu betiği normal masaüstü kullanıcısıyla çalıştırın. Gerekince sudo isteyecek.' >&2
    exit 1
fi
pano_root="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
pano_user="$(id -un)"
if [[ "$pano_root" == *'"'* || "$pano_root" == *'%'* || "$pano_root" == *$'\n'* || "$pano_root" == *'\'* ]]; then
    echo 'Klasör yolu tırnak, yüzde, ters eğik çizgi veya satır sonu içeremez.' >&2
    exit 1
fi
python3 -c 'import sys; assert sys.version_info >= (3,10), "Python 3.10+ gerekli"'
mkdir -p "$pano_root/data/media"
chmod 700 "$pano_root/data"
configured="$(python3 - "$pano_root" <<'PY'
import pathlib
import sqlite3
import sys
p = pathlib.Path(sys.argv[1]) / 'data' / 'okulpano.sqlite3'
configured = False
if p.exists():
    with sqlite3.connect(p) as db:
        has_meta = db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='meta'").fetchone()
        if has_meta:
            configured = bool(db.execute("SELECT 1 FROM meta WHERE key='password'").fetchone())
print('1' if configured else '0')
PY
)"
pano_unit="$(mktemp)"
trap 'rm -f "$pano_unit"' EXIT
cat > "$pano_unit" <<UNIT
[Unit]
Description=OkulPano local digital signage
After=network.target

[Service]
Type=simple
User=$pano_user
WorkingDirectory="$pano_root"
ExecStart=/usr/bin/python3 "$pano_root/server.py" --host 0.0.0.0 --port 8080 --data-dir "$pano_root/data"
Restart=on-failure
RestartSec=3
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=read-only
ReadWritePaths="$pano_root/data"
UMask=0077

[Install]
WantedBy=multi-user.target
UNIT
sudo install -m 644 "$pano_unit" /etc/systemd/system/okulpano.service
sudo systemctl daemon-reload
sudo systemctl enable --now okulpano.service
echo 'Sunucu hazır. Yönetim: http://localhost:8080/admin'
if [[ "$configured" == "0" ]]; then
    echo 'İlk kurulum sihirbazı için tarayıcıdan http://localhost:8080/admin veya http://PI_IP_ADRESI:8080/admin adresini açın.'
    echo '(İsteğe bağlı: terminalden şifre oluşturmak için python3 server.py --set-password kullanabilirsiniz.)'
fi
echo 'Kiosk kurulumu için README.md içindeki labwc adımını uygulayın.'
