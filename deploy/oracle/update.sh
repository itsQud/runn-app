#!/usr/bin/env bash
# Pull the latest code, rebuild and restart. Run as "ubuntu":  bash /opt/runn/deploy/oracle/update.sh
# Several people (and their Claude sessions) deploy this server. See .claude/skills/runn-deploy/SKILL.md.
#   DEPLOY_BY="name: what"  bash update.sh   — who is deploying, for the log
#   FORCE=1                                    — deploy even though a staged copy is live (it gets switched off)
set -euo pipefail
cd /opt/runn

# One deploy at a time.
exec 9>/run/lock/runn-deploy.lock
if ! flock -n 9; then
  echo "Another deploy is running right now:"; cat /run/lock/runn-deploy.owner 2>/dev/null || true
  exit 1
fi
echo "${DEPLOY_BY:-$(whoami)} since $(date -u +%FT%TZ)" > /run/lock/runn-deploy.owner

log() { echo "$(date -u +%FT%TZ) ${DEPLOY_BY:-$(whoami)} $*" | sudo tee -a /var/lib/runn/deploy.log >/dev/null; }

# Someone is testing a staged copy on the live service: don't silently replace it.
staged=$(systemctl cat runn 2>/dev/null | grep -E '^ExecStart=.+' | grep -v '/opt/runn/' || true)
if [ -n "$staged" ]; then
  echo "The live service runs a staged copy, not /opt/runn:"; echo "  $staged"
  echo "Last entries in /var/lib/runn/deploy.log:"; sudo tail -n 5 /var/lib/runn/deploy.log 2>/dev/null || true
  if [ "${FORCE:-}" != "1" ]; then
    echo "Ask whoever staged it first. To deploy main anyway and switch the staged copy off: FORCE=1 bash $0"
    exit 1
  fi
  for f in /etc/systemd/system/runn.service.d/*.conf; do
    if grep -q '^ExecStart=' "$f"; then
      sudo cp "$f" "/var/lib/runn/backups/$(basename "$f").bak-$(date +%F-%H%M%S)"
      sudo sed -i '/^ExecStart=/d' "$f"
    fi
  done
  sudo systemctl daemon-reload
  log "switched off staged copy: $staged"
fi

sudo -u runn mkdir -p /var/lib/runn/backups
sudo -u runn sqlite3 /var/lib/runn/runn.db ".backup '/var/lib/runn/backups/before-update-$(date +%F-%H%M).db'" 2>/dev/null || true
git pull --ff-only
npm ci
npm run build
sudo systemctl restart runn
sleep 3
sudo systemctl --no-pager --lines=5 status runn
log "deployed main $(git rev-parse --short HEAD)"
echo "Deployed $(node -p 'require("./package.json").version') ($(git rev-parse --short HEAD))"
