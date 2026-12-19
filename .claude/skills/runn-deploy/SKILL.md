---
name: runn-deploy
description: Use before deploying, staging or restarting Runn on the production VPS (runn.holymoly.tech), so several people and their Claude sessions don't overwrite each other's changes.
---

# Deploying Runn without stepping on each other

Paulius and Ignas (and Claude sessions working for either of them) all change the same server.
There is **one** live service, `runn` (systemd, port 8080 behind Caddy), running from `/opt/runn`.
Whatever that service runs is what every visitor sees, so the rules below keep two people from
undoing each other's work.

## The rules

1. **Live = main.** The live service only ever runs `/opt/runn` at the latest `main`. Get a change
   live by merging its PR into `main`, then running the update script. Never point `runn` at another
   folder, and never add an `ExecStart=` line to a drop-in under `/etc/systemd/system/runn.service.d/`.
2. **Deploy only with the script**, and say who you are:
   ```bash
   ssh runn-vps 'DEPLOY_BY="<person>: <PR or what>" bash /opt/runn/deploy/oracle/update.sh'
   ```
   It takes a lock (one deploy at a time), backs up the database, pulls `main`, builds, restarts,
   and writes a line to `/var/lib/runn/deploy.log`.
3. **The script stops if the live service runs a staged copy.** Don't force past it on your own.
   Read the last lines of `/var/lib/runn/deploy.log`, and ask the person whose work it is (or your
   user) whether they're done. Only with that answer, run with `FORCE=1`; it backs up the drop-in,
   removes only its `ExecStart` lines and logs it.
4. **Test unmerged work on the side, never on the live service.** For a staged copy use its own
   folder, its own copy of the database and its own port, as a separate unit:
   ```bash
   # once per stage, e.g. name=garmin-audit, port 8091
   sudo cp /var/lib/runn/runn.db /var/lib/runn/stage-<name>.db
   sudo systemd-run --unit=runn-stage-<name> --uid=runn --gid=runn \
     -p WorkingDirectory=/opt/runn-stage-<name> -p EnvironmentFile=/etc/runn.env \
     /usr/bin/env NODE_ENV=production PORT=<port> RUNN_DB=/var/lib/runn/stage-<name>.db \
     /opt/runn-stage-<name>/node_modules/.bin/tsx server/index.ts
   ssh -L <port>:127.0.0.1:<port> runn-vps   # then open http://localhost:<port>
   ```
   `env` sets `PORT` and `RUNN_DB` on the command itself, because values in `/etc/runn.env` would
   override `-E` ones and the stage would grab the live port and database. Stop it with `sudo systemctl stop runn-stage-<name>` and remove the folder when done.
   A stage never writes to `/var/lib/runn/runn.db`, sends no real emails or Garmin pushes unless that
   is what you are testing, and you log it: `echo "$(date -u +%FT%TZ) <person> staged <name> on :<port>" | sudo tee -a /var/lib/runn/deploy.log`.
5. **Settings that aren't code** (environment files, `/etc/runn.env`, drop-ins with `Environment=`
   or `EnvironmentFile=`) are shared. Add to them; don't remove someone else's lines. Write what you
   changed to the deploy log.
6. **Before you finish**, check the live site really serves your build:
   `curl -s https://runn.holymoly.tech/ | grep -o 'index-[^"]*\.js'` should match the `dist/assets`
   file in `/opt/runn`, and `systemctl cat runn | grep ExecStart` should show `/opt/runn`.

## Production needs a person's go-ahead

Deploying, forcing past a staged copy and editing systemd are production changes: do them only when
your user asked for this deploy. If you find the other person's work in the way, report it instead of
undoing it.
