#!/usr/bin/env bash
# Pull the latest code, rebuild and restart. Run as root on the server: bash /opt/runn/deploy/oracle/update.sh
set -euo pipefail
umask 022
cd /opt/runn
sudo -u runn mkdir -p /var/lib/runn/backups
sudo -u runn sqlite3 /var/lib/runn/runn.db ".backup '/var/lib/runn/backups/before-update-$(date +%F-%H%M).db'" 2>/dev/null || true
git pull --ff-only
npm ci
npm run build
sudo systemctl restart runn
sleep 3
sudo systemctl --no-pager --lines=5 status runn
echo "Deployed $(node -p 'require("./package.json").version') ($(git rev-parse --short HEAD))"
