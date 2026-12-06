#!/usr/bin/env bash
set -euo pipefail
python3 - <<'PY'
import time
import urllib.request
for _ in range(60):
    try:
        with urllib.request.urlopen('http://127.0.0.1:8080/api/status', timeout=2) as response:
            if response.status == 200:
                break
    except OSError:
        pass
    time.sleep(1)
else:
    raise SystemExit('OkulPano sunucusuna ulaşılamadı. systemctl status okulpano ile kontrol edin.')
PY
if command -v chromium >/dev/null 2>&1; then
    pano_browser=chromium
elif command -v chromium-browser >/dev/null 2>&1; then
    pano_browser=chromium-browser
else
    echo 'Chromium bulunamadı. Raspberry Pi OS masaüstü sürümünü kullanın.' >&2
    exit 1
fi
exec "$pano_browser" --kiosk --noerrdialogs --disable-infobars --no-first-run --autoplay-policy=no-user-gesture-required http://localhost:8080/display
