#!/usr/bin/env bash
# Update the code, rebuild and restart. Run on the server:
#   bash /opt/runn/deploy/oracle/update.sh [commit]     (default: the latest main)
# The commit must be on main. If the build fails or the app doesn't answer afterwards, the previous version
# is put back and the script ends with an error. GitHub Actions runs it through ci-deploy.sh after each merge.
set -euo pipefail
umask 022

APP=/opt/runn
BACKUPS=/var/lib/runn/backups

healthy() {
  local port
  port="$(sudo sed -n 's/^PORT=//p' /etc/runn.env | tail -1 | tr -dc '0-9')"
  for _ in $(seq 30); do
    sleep 2
    if curl -fsS -o /dev/null --max-time 5 "http://127.0.0.1:${port:-8080}/" 2>/dev/null; then return 0; fi
  done
  return 1
}

install_and_restart() {
  npm ci && npm run build && sudo systemctl restart runn && healthy
}

# A function, so bash has read the whole file before git replaces it.
main() {
  cd "$APP"
  exec 9>/tmp/runn-deploy.lock
  flock -w 900 9 || { echo "Another deploy is still running"; exit 1; }

  git fetch origin main
  local target previous
  target="$(git rev-parse --verify "${1:-origin/main}^{commit}")"
  previous="$(git rev-parse HEAD)"
  git merge-base --is-ancestor "$target" origin/main || { echo "$target is not on main"; exit 1; }
  if [[ -n "${1:-}" ]] && git merge-base --is-ancestor "$target" HEAD; then
    echo "Already live: $(git rev-parse --short HEAD) contains $(git rev-parse --short "$target")"
    exit 0
  fi

  # No backup, no deploy. Only this script's own backups are thinned out (the 20 newest stay).
  sudo -u runn mkdir -p "$BACKUPS"
  sudo -u runn sqlite3 /var/lib/runn/runn.db ".backup '$BACKUPS/before-update-$(date +%F-%H%M%S).db'"
  sudo -u runn bash -c "ls -1t '$BACKUPS'/before-update-*.db | tail -n +21 | xargs -r rm --"

  git merge --ff-only "$target"
  if ! install_and_restart; then
    echo "The new version failed, going back to $(git rev-parse --short "$previous")"
    sudo journalctl -u runn -n 20 --no-pager -o cat > "/tmp/runn-failed-deploy.log" || true
    git reset --hard "$previous"
    install_and_restart || echo "The previous version does not answer either: check 'journalctl -u runn'"
    exit 1
  fi
  echo "Deployed $(node -p 'require("./package.json").version') ($(git rev-parse --short HEAD))"
}

main "$@"
exit
