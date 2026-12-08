"""Run on the studio VPS after uploading the three public static assets.

Only adds the /vibemobile/ location to the existing HTTPS vhost. No Next.js
release, environment file or application service is changed.
"""
from pathlib import Path
import hashlib
import json
import subprocess
import time

site = Path('/etc/nginx/sites-available/kayaxstudio.com')
assets = Path('/srv/kayaxstudio/vibemobile-releases/20261018-oauth-v1')
files = ['index.html', 'privacy.html', 'style.css']
for name in files:
    if not (assets / name).is_file():
        raise SystemExit('Missing asset: ' + name)

original = site.read_text()
start = '    # BEGIN VIBEMOBILE PUBLISHER PAGES\n'
end = '    # END VIBEMOBILE PUBLISHER PAGES\n'
block = start + '''    location = /vibemobile { return 308 /vibemobile/; }
    location ^~ /vibemobile/ {
        alias /srv/kayaxstudio/vibemobile-releases/20261018-oauth-v1/;
        index index.html;
        autoindex off;
    }
''' + end
verification = assets / 'google14bce7336aa46272.html'
if verification.is_file():
    if verification.read_text().strip() != 'google-site-verification: google14bce7336aa46272.html':
        raise SystemExit('Unexpected verification file contents.')
    block = block.replace(end, '    location = /google14bce7336aa46272.html { alias /srv/kayaxstudio/vibemobile-releases/20261018-oauth-v1/google14bce7336aa46272.html; }\n' + end)
if start in original:
    if end not in original:
        raise SystemExit('Incomplete existing location; inspect manually.')
    before, rest = original.split(start, 1)
    _, after = rest.split(end, 1)
    updated = before + block + after
else:
    anchor = '    location = /api/contact {'
    if original.count(anchor) != 1:
        raise SystemExit('Unexpected vhost structure; inspect manually.')
    updated = original.replace(anchor, block + '\n' + anchor, 1)

backup = site.with_name(site.name + '.before-vibemobile-' + str(time.time_ns()))
if updated != original:
    backup.write_text(original)
    site.write_text(updated)
    try:
        subprocess.run(['nginx', '-t'], check=True)
        subprocess.run(['systemctl', 'reload', 'nginx'], check=True)
    except BaseException:
        site.write_text(original)
        subprocess.run(['nginx', '-t'], check=True)
        subprocess.run(['systemctl', 'reload', 'nginx'], check=True)
        raise

print(json.dumps({'published': True, 'backup': str(backup) if updated != original else None,
                  'assets': {name: hashlib.sha256((assets / name).read_bytes()).hexdigest() for name in files}}))
