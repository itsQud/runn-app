#!/usr/bin/env bash
# One-time setup of Runn on a fresh Oracle Cloud "Always Free" Ubuntu VM (22.04 or 24.04, x86 or ARM).
# Run as the default "ubuntu" user:   bash setup.sh runn.example.lt
# Installs Node.js 24, Caddy (automatic HTTPS), opens ports 80/443, clones and builds Runn,
# and starts it as a systemd service that restarts on failure and after reboots.
set -euo pipefail

DOMAIN="${1:?Usage: bash setup.sh your-domain.lt [git-url] [branch]}"
REPO="${2:-git@github.com:itsQud/runn-app.git}"
BRANCH="${3:-feature-dashboard-ui-10296059230059215463}"
APP_DIR=/opt/runn
DATA_DIR=/var/lib/runn
ENV_FILE=/etc/runn.env
HERE="$(cd "$(dirname "$0")" && pwd)"

echo "==> Swap (the free 1 GB server needs it to build the app)"
if ! swapon --show | grep -q /swapfile; then
  sudo fallocate -l 2G /swapfile
  sudo chmod 600 /swapfile
  sudo mkswap /swapfile
  sudo swapon /swapfile
  grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab >/dev/null
fi

echo "==> System packages"
sudo apt-get update -y
sudo apt-get install -y curl git ca-certificates gnupg debian-keyring debian-archive-keyring apt-transport-https iptables-persistent sqlite3

echo "==> Node.js 24"
if ! command -v node >/dev/null || [[ "$(node -p 'process.versions.node.split(".")[0]')" -lt 24 ]]; then
  curl -fsSL https://deb.nodesource.com/setup_24.x | sudo -E bash -
  sudo apt-get install -y nodejs
fi
node -v

echo "==> Caddy"
if ! command -v caddy >/dev/null; then
  curl -1sLf https://dl.cloudsmith.io/public/caddy/stable/gpg.key | sudo gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt | sudo tee /etc/apt/sources.list.d/caddy-stable.list >/dev/null
  sudo apt-get update -y
  sudo apt-get install -y caddy
fi

echo "==> Firewall: open 80 and 443 (Oracle's Ubuntu images block them by default)"
# Insert before Oracle's catch-all REJECT rule, otherwise the ACCEPT never matches.
for port in 80 443; do
  if ! sudo iptables -C INPUT -p tcp --dport "$port" -m state --state NEW -j ACCEPT 2>/dev/null; then
    reject_line="$(sudo iptables -L INPUT --line-numbers -n | awk '/REJECT/ {print $1; exit}')"
    sudo iptables -I INPUT "${reject_line:-1}" -p tcp --dport "$port" -m state --state NEW -j ACCEPT
  fi
done
sudo netfilter-persistent save

echo "==> App user and folders"
id runn >/dev/null 2>&1 || sudo useradd --system --create-home --home-dir /home/runn --shell /usr/sbin/nologin runn
sudo mkdir -p "$APP_DIR" "$DATA_DIR"
sudo chown -R ubuntu:ubuntu "$APP_DIR"
sudo chown -R runn:runn "$DATA_DIR"
sudo chmod 750 "$DATA_DIR"

echo "==> Code"
if [[ ! -d "$APP_DIR/.git" ]]; then
  git clone --branch "$BRANCH" "$REPO" "$APP_DIR"
else
  git -C "$APP_DIR" fetch origin "$BRANCH" && git -C "$APP_DIR" checkout "$BRANCH" && git -C "$APP_DIR" pull --ff-only
fi
cd "$APP_DIR"
npm ci
npm run build

echo "==> Settings file $ENV_FILE"
if [[ ! -f "$ENV_FILE" ]]; then
  sudo tee "$ENV_FILE" >/dev/null <<ENV
# Runn production settings. Edit with: sudo nano $ENV_FILE   then: sudo systemctl restart runn
APP_ORIGIN=https://$DOMAIN
RUNN_DATA_DIR=$DATA_DIR
PORT=8080
ANTHROPIC_API_KEY=
ANTHROPIC_WORKSPACE_ID=
STRIPE_SECRET_KEY=
STRIPE_PRICE_ID=
STRIPE_WEBHOOK_SECRET=
STRAVA_CLIENT_ID=
STRAVA_CLIENT_SECRET=
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
ENV
  sudo chown root:runn "$ENV_FILE"
  sudo chmod 640 "$ENV_FILE"
fi

echo "==> Service"
sudo cp "$HERE/runn.service" /etc/systemd/system/runn.service
sudo systemctl daemon-reload
sudo systemctl enable --now runn
sleep 3
sudo systemctl --no-pager --lines=5 status runn || true

echo "==> Caddy (HTTPS for $DOMAIN)"
sed "s/{{DOMAIN}}/$DOMAIN/" "$HERE/Caddyfile" | sudo tee /etc/caddy/Caddyfile >/dev/null
sudo systemctl reload caddy

cat <<DONE

Done. Next:
  1. Put your keys into $ENV_FILE:   sudo nano $ENV_FILE
  2. Restart:                        sudo systemctl restart runn
  3. Open https://$DOMAIN (the domain's A record must point to this server's public IP).
Logs: journalctl -u runn -f      Update later: bash $APP_DIR/deploy/oracle/update.sh
DONE
