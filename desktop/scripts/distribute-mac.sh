#!/usr/bin/env bash
set -euo pipefail

: "${CSC_LINK:?Missing Developer ID Application certificate}"
: "${CSC_KEY_PASSWORD:?Missing certificate password}"
: "${NOTARY_KEY_BASE64:?Missing App Store Connect team API key}"
: "${NOTARY_KEY_ID:?Missing notarization key ID}"
: "${NOTARY_ISSUER:?Missing notarization issuer ID}"
: "${APPLE_TEAM_ID:?Missing expected Apple Team ID}"

arch=${1:?Missing architecture}
version=$(node -p 'require("./package.json").version')
[[ ${GITHUB_REF_NAME:-desktop-v$version} == "desktop-v$version" ]]
case "$arch" in x64|arm64) ;; *) exit 2 ;; esac

key_dir=$(mktemp -d)
trap 'rm -f -- "$key_dir/AuthKey_$NOTARY_KEY_ID.p8"; rmdir -- "$key_dir"' EXIT
key="$key_dir/AuthKey_$NOTARY_KEY_ID.p8"
umask 077
printf '%s' "$NOTARY_KEY_BASE64" | base64 --decode > "$key"
unset NOTARY_KEY_BASE64

npm run dist:mac -- "--$arch" --config.forceCodeSigning=true --config.dmg.sign=true
dmg="dist/kayaXstudio-Desktop-$version-macOS-$arch.dmg"
codesign --verify --strict --verbose=2 "$dmg"
signing_info=$(codesign -dv --verbose=4 "$dmg" 2>&1)
grep -Fxq "TeamIdentifier=$APPLE_TEAM_ID" <<< "$signing_info"
grep -q '^Authority=Developer ID Application:' <<< "$signing_info"
result=$(xcrun notarytool submit "$dmg" --key "$key" --key-id "$NOTARY_KEY_ID" --issuer "$NOTARY_ISSUER" --wait --output-format json)
printf '%s\n' "$result"
[[ $(printf '%s' "$result" | /usr/bin/plutil -extract status raw -) == Accepted ]]
xcrun stapler staple "$dmg"
xcrun stapler validate "$dmg"
spctl --assess --type open --context context:primary-signature --verbose=2 "$dmg"
