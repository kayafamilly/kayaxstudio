#!/usr/bin/env bash
set -euo pipefail
current=/srv/kayaxstudio/current
expected=/srv/kayaxstudio/releases/20261004-gmailvibe-diagnostics-v7
release=/srv/kayaxstudio/releases/20261004-management-v2
next=/srv/kayaxstudio/current.next-management-20261004
test "$(readlink -f "$current")" = "$expected"
test -f "$release/.next/BUILD_ID"
test ! -e "$next"
active_sessions() { ss -Htn state established '( sport = :3013 )' | wc -l; }
test "$(active_sessions)" -eq 0
sleep 5
test "$(active_sessions)" -eq 0
test "$(readlink -f "$current")" = "$expected"
rollback() {
  if test "$(readlink -f "$current")" = "$release"; then
    systemctl disable --now kayaxstudio-analytics-prune.timer >/dev/null 2>&1 || true
    ln -s "$expected" "$next.rollback"
    mv -Tf "$next.rollback" "$current"
    systemctl restart kayaxstudio.service kayaxstudio-gmailvibe-ws.service
  fi
}
trap rollback ERR
ln -s "$release" "$next"
mv -Tf "$next" "$current"
systemctl restart kayaxstudio.service kayaxstudio-gmailvibe-ws.service
for attempt in $(seq 1 25); do
  if curl --fail --silent --output /dev/null http://127.0.0.1:3012/management; then break; fi
  sleep 1
done
curl --fail --silent --show-error --output /dev/null https://kayaxstudio.com/management
for path in fr en fr/labs en/labs fr/labs/gmailvibe api/vibetest/access api/gmailvibe/status api/reviews; do
  curl --fail --silent --show-error --output /dev/null "https://kayaxstudio.com/$path"
done
test "$(curl --silent --output /dev/null --write-out '%{http_code}' https://kayaxstudio.com/api/management/data)" = 401
for attempt in $(seq 1 45); do
  if test "$(curl --silent --output /dev/null --write-out '%{http_code}' http://127.0.0.1:3013/ || true)" = 426; then break; fi
  sleep 1
done
test "$(curl --silent --output /dev/null --write-out '%{http_code}' http://127.0.0.1:3013/ || true)" = 426
systemctl is-active --quiet kayaxstudio.service
systemctl is-active --quiet kayaxstudio-gmailvibe-ws.service
test "$(readlink -f "$current")" = "$release"
install -m 644 "$release/deploy/kayaxstudio-analytics-prune.service" /etc/systemd/system/kayaxstudio-analytics-prune.service
install -m 644 "$release/deploy/kayaxstudio-analytics-prune.timer" /etc/systemd/system/kayaxstudio-analytics-prune.timer
systemctl daemon-reload
systemctl start kayaxstudio-analytics-prune.service
systemctl enable --now kayaxstudio-analytics-prune.timer
systemctl is-active --quiet kayaxstudio-analytics-prune.timer
trap - ERR
printf 'management_active=%s\n' "$release"
