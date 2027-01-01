#!/usr/bin/env bash
# Turn automatic deploys on or off. Run once on the server, as the user who owns /opt/runn:
#   bash /opt/runn/deploy/oracle/auto-deploy.sh on|off
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
case "${1:-}" in
  on)
    # The timer pulls unattended, so the repository must be readable without a password prompt.
    GIT_TERMINAL_PROMPT=0 git -C /opt/runn ls-remote --exit-code origin main >/dev/null
    sed "s/{{USER}}/$(whoami)/" "$HERE/runn-deploy.service" | sudo tee /etc/systemd/system/runn-deploy.service >/dev/null
    sudo cp "$HERE/runn-deploy.timer" /etc/systemd/system/runn-deploy.timer
    sudo systemctl daemon-reload
    sudo systemctl enable --now runn-deploy.timer
    sudo systemctl start --no-block runn-deploy.service
    echo "Automatic deploys are on. Follow along: journalctl -u runn-deploy -f"
    ;;
  off)
    sudo systemctl disable --now runn-deploy.timer
    echo "Automatic deploys are off. Deploy by hand: bash /opt/runn/deploy/oracle/update.sh"
    ;;
  *) echo "Usage: bash $0 on|off"; exit 1 ;;
esac
