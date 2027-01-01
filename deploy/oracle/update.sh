#!/usr/bin/env bash
# Put the latest code live: back up the database, build, restart, check, and go back if it fails.
#   bash /opt/runn/deploy/oracle/update.sh          by hand: deploys the latest main
#   bash /opt/runn/deploy/oracle/update.sh --auto   runn-deploy.timer, every minute: deploys the `live`
#                                                   branch, which CI moves to main once all checks pass
# DEPLOY_BY="name: what"  who is deploying, for /var/lib/runn/deploy.log
# FORCE=1                 deploy by hand even though a staged copy is live (it gets switched off)
# How it fits together: docs/RELEASING.md, "Deploying".
set -euo pipefail
umask 022

APP=/opt/runn
DATA=/var/lib/runn
FAILED="$DATA/deploy-failed" # the commit that last failed, so the timer doesn't try it every minute
AUTO=0
[[ "${1:-}" == "--auto" ]] && AUTO=1
WHO="${DEPLOY_BY:-$([[ $AUTO == 1 ]] && echo auto || whoami)}"
cd "$APP"

log() { echo "$(date -u +%FT%TZ) $WHO $*" | sudo tee -a "$DATA/deploy.log"; }

# One deploy at a time.
exec 9>/run/lock/runn-deploy.lock
if ! flock -n 9; then
  [[ $AUTO == 1 ]] && exit 0
  echo "Another deploy is running right now. Try again in a few minutes."
  exit 1
fi

# dist/version.json is written only after a deploy passed its health check.
live_commit() { node -p 'JSON.parse(require("fs").readFileSync("dist/version.json", "utf8")).commit' 2>/dev/null || true; }

if [[ $AUTO == 1 ]]; then
  git fetch --quiet origin main '+refs/heads/live*:refs/remotes/origin/live*'
  TARGET="$(git rev-parse --verify --quiet refs/remotes/origin/live || true)"
  [[ -n "$TARGET" ]] || exit 0
  [[ "$(live_commit)" != "$TARGET" ]] || exit 0
  [[ "$(sudo cat "$FAILED" 2>/dev/null || true)" != "$TARGET" ]] || exit 0
  # Somebody deployed something newer by hand: leave it.
  if [[ "$(git rev-parse HEAD)" != "$TARGET" ]] && git merge-base --is-ancestor "$TARGET" HEAD; then exit 0; fi
else
  git fetch origin main
  TARGET="$(git rev-parse origin/main)"
fi

# The live service runs a staged copy: somebody is testing on it, don't silently replace it.
staged="$(systemctl cat runn 2>/dev/null | grep -E '^ExecStart=.+' | grep -v "$APP/" || true)"
if [[ -n "$staged" ]]; then
  if [[ $AUTO == 1 || "${FORCE:-}" != 1 ]]; then
    echo "The live service runs a staged copy, not $APP: $staged"
    echo "Ask whoever staged it. To deploy main anyway and switch the staged copy off: FORCE=1 bash $0"
    exit 1
  fi
  sudo mkdir -p "$DATA/backups"
  for f in /etc/systemd/system/runn.service.d/*.conf; do
    if grep -q '^ExecStart=' "$f"; then
      sudo cp "$f" "$DATA/backups/$(basename "$f").bak-$(date +%F-%H%M%S)"
      sudo sed -i '/^ExecStart=/d' "$f"
    fi
  done
  sudo systemctl daemon-reload
  log "switched off staged copy: $staged"
fi

if [[ "$(git symbolic-ref --short -q HEAD || true)" != main ]] || ! git diff --quiet HEAD --; then
  echo "$APP is not a clean checkout of main. Nothing was deployed."
  exit 1
fi

# Go back to what last ran: HEAD can already be the new commit if an earlier deploy was interrupted.
PREV="$(live_commit)"
if [[ -z "$PREV" ]] || ! git merge-base --is-ancestor "$PREV" HEAD 2>/dev/null; then PREV="$(git rev-parse HEAD)"; fi
PORT="$(sudo sed -n 's/^PORT=//p' /etc/runn.env | tail -n 1 | tr -d "\"' \r")"
PORT="${PORT:-8080}"

# No backup, no deploy. The newest 10 automatic ones are kept; those made by hand are never deleted.
sudo -u runn mkdir -p "$DATA/backups"
if sudo test -f "$DATA/runn.db"; then
  prefix="$([[ $AUTO == 1 ]] && echo auto-update || echo before-update)"
  sudo -u runn sqlite3 "$DATA/runn.db" ".timeout 15000" ".backup '$DATA/backups/$prefix-$(date +%F-%H%M%S).db'"
  sudo find "$DATA/backups" -maxdepth 1 -name 'auto-update-*.db' | sort | head -n -10 | xargs -r sudo rm -f --
fi

# The site answers and the service is still the same process 10 seconds later (no crash loop).
healthy() {
  local pid
  for _ in $(seq 1 30); do
    if curl -fsS -o /dev/null --max-time 5 "http://127.0.0.1:$PORT/" 2>/dev/null; then
      pid="$(systemctl show -p MainPID --value runn)"
      sleep 10
      [[ "$pid" != 0 && "$(systemctl show -p MainPID --value runn)" == "$pid" ]] &&
        curl -fsS -o /dev/null --max-time 5 "http://127.0.0.1:$PORT/" && return 0
      return 1
    fi
    sleep 2
  done
  return 1
}

# Each step is chained with && because `set -e` is off inside a function used in an `if`.
build_and_restart() { npm ci && npm run build && sudo systemctl restart runn && healthy; }

git merge --ff-only "$TARGET"
if build_and_restart; then
  echo "{\"commit\":\"$TARGET\"}" > dist/version.json
  sudo rm -f "$FAILED"
  log "deployed main ${TARGET:0:7}"
  exit 0
fi

log "FAILED ${TARGET:0:7}, going back to ${PREV:0:7}"
echo "$TARGET" | sudo tee "$FAILED" >/dev/null
sudo journalctl -u runn -n 40 --no-pager || true
git reset --keep "$PREV"
if build_and_restart; then
  echo "{\"commit\":\"$PREV\",\"failed\":\"$TARGET\"}" > dist/version.json
  log "back on ${PREV:0:7}"
else
  log "GOING BACK FAILED TOO, the site needs a person (${PREV:0:7})"
fi
exit 1
