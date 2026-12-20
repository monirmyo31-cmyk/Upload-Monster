#!/usr/bin/env bash
# One-time (and safe to re-run) setup of the answering service on a fresh
# Ubuntu server, e.g. an Oracle Cloud "Always Free" VM. Run as root:
#   curl -fsSL https://raw.githubusercontent.com/monirmyo31-cmyk/Upload-Monster/<branch>/voicemail-assistant/deploy/setup.sh | sudo BRANCH=<branch> bash
#
# What it does: installs Node.js and Caddy, gets the code, runs the server as a
# service that restarts on crash and on reboot, and serves it over HTTPS.
# Secrets are NOT in here: put them in /etc/voicemail-assistant.env afterwards
# (see .env.example) and run: systemctl restart voicemail-assistant
set -euo pipefail

REPO="${REPO:-https://github.com/monirmyo31-cmyk/Upload-Monster.git}"
BRANCH="${BRANCH:-main}"
APP_DIR=/opt/upload-monster
SVC_DIR="$APP_DIR/voicemail-assistant"
DATA_DIR=/var/lib/voicemail-assistant
ENV_FILE=/etc/voicemail-assistant.env
NODE_VERSION="${NODE_VERSION:-22.12.0}"
export DEBIAN_FRONTEND=noninteractive

echo "== packages"
apt-get update -y
apt-get install -y git curl ca-certificates gnupg iptables-persistent xz-utils
if ! apt-get install -y caddy; then   # not in Ubuntu 22.04's own packages: use Caddy's official repository
  curl -fsSL https://dl.cloudsmith.io/public/caddy/stable/gpg.key | gpg --dearmor --yes -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -fsSL https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt > /etc/apt/sources.list.d/caddy-stable.list
  apt-get update -y && apt-get install -y caddy
fi

echo "== swap (small VMs have 1 GB of memory)"
if ! swapon --show | grep -q /swapfile; then
  fallocate -l 1G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
  grep -q /swapfile /etc/fstab || echo "/swapfile none swap sw 0 0" >> /etc/fstab
fi

echo "== Node.js $NODE_VERSION"
if ! command -v node >/dev/null || [ "$(node -v)" != "v$NODE_VERSION" ]; then
  case "$(uname -m)" in x86_64) ARCH=x64 ;; aarch64) ARCH=arm64 ;; *) echo "unsupported CPU"; exit 1 ;; esac
  curl -fsSL "https://nodejs.org/dist/v$NODE_VERSION/node-v$NODE_VERSION-linux-$ARCH.tar.xz" | tar -xJ -C /usr/local --strip-components=1
fi
node -v

echo "== service user and code"
id voicemail >/dev/null 2>&1 || useradd --system --home "$DATA_DIR" --shell /usr/sbin/nologin voicemail
mkdir -p "$DATA_DIR" && chown voicemail:voicemail "$DATA_DIR" && chmod 700 "$DATA_DIR"
if [ -d "$APP_DIR/.git" ]; then
  git -C "$APP_DIR" fetch --depth 1 origin "$BRANCH" && git -C "$APP_DIR" checkout -q -B "$BRANCH" FETCH_HEAD
else
  git clone --depth 1 --branch "$BRANCH" "$REPO" "$APP_DIR"
fi
(cd "$SVC_DIR" && npm ci --omit=dev)

echo "== address"
IP="$(curl -fsS https://api.ipify.org)"
HOST="${HOST:-$(echo "$IP" | tr . -).sslip.io}"   # sslip.io maps 1-2-3-4.sslip.io to 1.2.3.4, so HTTPS works without buying a domain
echo "public address $IP, host name $HOST"

if [ ! -f "$ENV_FILE" ]; then
  install -m 600 -o root -g voicemail /dev/null "$ENV_FILE"
  cat > "$ENV_FILE" <<ENV
PUBLIC_URL=https://$HOST
PORT=8090
DATA_DIR=$DATA_DIR
AI_MODEL=claude-haiku-5-5
# Fill these in, then: systemctl restart voicemail-assistant
ANTHROPIC_API_KEY=
TWILIO_ACCOUNT_SID=
TWILIO_AUTH_TOKEN=
ELEVENLABS_API_KEY=
ENV
  chmod 640 "$ENV_FILE"
fi

echo "== service"
cat > /etc/systemd/system/voicemail-assistant.service <<UNIT
[Unit]
Description=AI answering service for missed calls
After=network-online.target
Wants=network-online.target

[Service]
User=voicemail
WorkingDirectory=$SVC_DIR
EnvironmentFile=$ENV_FILE
ExecStart=/usr/local/bin/node server.mjs
Restart=always
RestartSec=3
NoNewPrivileges=true
ProtectSystem=strict
ReadWritePaths=$DATA_DIR
PrivateTmp=true

[Install]
WantedBy=multi-user.target
UNIT
systemctl daemon-reload
systemctl enable voicemail-assistant
systemctl restart voicemail-assistant

echo "== HTTPS (Caddy gets and renews the certificate by itself)"
cat > /etc/caddy/Caddyfile <<CADDY
$HOST {
	reverse_proxy 127.0.0.1:8090
}
CADDY

echo "== firewall: open 80 and 443 (Oracle's Ubuntu images block them by default)"
for p in 80 443; do
  if ! iptables -C INPUT -p tcp --dport $p -m state --state NEW -j ACCEPT 2>/dev/null; then
    REJECT_AT="$(iptables -L INPUT --line-numbers -n | awk '$2=="REJECT"{print $1; exit}')"
    iptables -I INPUT "${REJECT_AT:-1}" -p tcp --dport $p -m state --state NEW -j ACCEPT
  fi
done
netfilter-persistent save
systemctl restart caddy

echo
echo "Done. Owner app:      https://$HOST/app/"
echo "      Twilio webhook: https://$HOST/voice/incoming"
echo "Next: put the keys in $ENV_FILE and run: systemctl restart voicemail-assistant"
