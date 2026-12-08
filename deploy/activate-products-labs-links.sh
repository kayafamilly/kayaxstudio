#!/usr/bin/env bash
set -euo pipefail

expected=/srv/kayaxstudio/releases/20261001-gmailvibe-onboarding-review-v2
release=/srv/kayaxstudio/releases/20261001-products-labs-links-v1
current=/srv/kayaxstudio/current
next=/srv/kayaxstudio/current.next-products-labs-links-v1

test "$(readlink -f "$current")" = "$expected"
test ! -e "$next"
test -f "$release/.next/BUILD_ID"
systemctl is-active --quiet kayaxstudio.service
systemctl is-active --quiet kayaxstudio-gmailvibe-ws.service

fr_html=$(mktemp /tmp/kayax-products-fr.XXXXXX)
en_html=$(mktemp /tmp/kayax-products-en.XXXXXX)
trap 'rm -f -- "$fr_html" "$en_html"' EXIT

rollback() {
  if test "$(readlink -f "$current")" = "$release"; then
    ln -s "$expected" "$next.rollback"
    mv -Tf "$next.rollback" "$current"
    systemctl restart kayaxstudio.service kayaxstudio-gmailvibe-ws.service
  fi
}
trap rollback ERR

ln -s "$release" "$next"
mv -Tf "$next" "$current"
systemctl restart kayaxstudio.service kayaxstudio-gmailvibe-ws.service

ready=0
for attempt in $(seq 1 30); do
  if curl --fail --silent --output /dev/null http://127.0.0.1:3012/fr/labs; then
    ready=1
    break
  fi
  sleep 1
done
test "$ready" -eq 1

curl --fail --silent --show-error http://127.0.0.1:3012/fr --output "$fr_html"
curl --fail --silent --show-error http://127.0.0.1:3012/en --output "$en_html"
test "$(grep -oE '<a aria-label="Voir le produit: (VibeMobileStudio|Recruitment-Agent)"[^>]*href="/fr/labs">' "$fr_html" | wc -l)" -eq 2
test "$(grep -oE '<a aria-label="Visit product: (VibeMobileStudio|Recruitment-Agent)"[^>]*href="/en/labs">' "$en_html" | wc -l)" -eq 2
grep -q 'href="https://www.nice-to-meet-u.com/"' "$fr_html"
grep -q 'href="https://www.my-rideshare.com/"' "$fr_html"
curl --fail --silent --show-error --output /dev/null http://127.0.0.1:3012/en/labs
curl --noproxy '*' --resolve kayaxstudio.com:443:127.0.0.1 --fail --silent --show-error --output /dev/null https://kayaxstudio.com/fr/labs
systemctl is-active --quiet kayaxstudio.service
systemctl is-active --quiet kayaxstudio-gmailvibe-ws.service
test "$(readlink -f "$current")" = "$release"

trap - ERR
printf 'active_release=%s\n' "$release"
