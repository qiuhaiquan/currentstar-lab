#!/usr/bin/env bash
# Deploy CurrentStar update server to qhq@qhq-webside.cc (passwordless SSH) on port 18765.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
REMOTE="${REMOTE:-qhq@qhq-webside.cc}"
DIR="${REMOTE_DIR:-/home/qhq/currentstar-updates}"
PORT="${UPDATE_PORT:-18765}"

for attempt in 1 2 3 4 5; do
  if ssh -o BatchMode=yes -o ConnectTimeout=15 "$REMOTE" "mkdir -p '$DIR/files' '$DIR/plugins' && (ss -ltn | grep -q ':${PORT} ' && echo 'WARN: port ${PORT} already in use' || true)"; then
    break
  fi
  if [ "$attempt" = 5 ]; then echo 'ssh failed after retries' >&2; exit 1; fi
  sleep 2
done
cp "$ROOT/update-server/server.py" /tmp/currentstar_server.py
cp "$ROOT/update-server/plugins/marketplace.json" /tmp/currentstar_marketplace.json
cp "$ROOT/update-server/plugins/index.html" /tmp/currentstar_market_index.html
cp "$ROOT/update-server/plugins/developer.html" /tmp/currentstar_market_developer.html
for attempt in 1 2 3 4 5; do
  if scp -q -o BatchMode=yes -o ConnectTimeout=15 /tmp/currentstar_server.py "$REMOTE:$DIR/server.py" && \
     scp -q -o BatchMode=yes -o ConnectTimeout=15 /tmp/currentstar_marketplace.json "$REMOTE:$DIR/plugins/marketplace.json" && \
     scp -q -o BatchMode=yes -o ConnectTimeout=15 /tmp/currentstar_market_index.html "$REMOTE:$DIR/plugins/index.html" && \
     scp -q -o BatchMode=yes -o ConnectTimeout=15 /tmp/currentstar_market_developer.html "$REMOTE:$DIR/plugins/developer.html"; then
    break
  fi
  if [ "$attempt" = 5 ]; then echo 'scp failed after retries' >&2; exit 1; fi
  sleep 2
done
ssh -o BatchMode=yes "$REMOTE" "python3 -m py_compile '$DIR/server.py'"

# Create/update systemd unit (sudo is passwordless on this host).
ssh -o BatchMode=yes "$REMOTE" "cat > /tmp/currentstar-update.service <<'EOF'
[Unit]
Description=CurrentStar Lab Update Server
After=network.target

[Service]
Type=simple
User=qhq
WorkingDirectory=$DIR
ExecStart=/usr/bin/python3 $DIR/server.py --host 0.0.0.0 --port $PORT --root $DIR
Restart=always
RestartSec=3

[Install]
WantedBy=multi-user.target
EOF
sudo -n mv /tmp/currentstar-update.service /etc/systemd/system/currentstar-update.service
sudo -n systemctl daemon-reload
sudo -n systemctl enable currentstar-update.service >/dev/null 2>&1 || true
sudo -n systemctl restart currentstar-update.service
sleep 1
sudo -n systemctl --no-pager --full status currentstar-update.service | head -12
echo '--- health'
curl -sS --max-time 5 http://127.0.0.1:${PORT}/health || true
echo"
