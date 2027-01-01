#!/usr/bin/env bash
# The only command GitHub's deploy key may run (see "Automatinis diegimas" in docs/DEPLOY-oracle.md).
# It takes one commit hash and nothing else; update.sh then checks that the commit is on main.
set -euo pipefail
sha="${SSH_ORIGINAL_COMMAND:-}"
[[ "$sha" =~ ^[0-9a-f]{40}$ ]] || { echo "Expected a commit hash"; exit 2; }
exec bash /opt/runn/deploy/oracle/update.sh "$sha"
