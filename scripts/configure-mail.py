"""Merge supplied SMTP and Turnstile settings into the server's .env without logging values."""
import json
import os
import re
from pathlib import Path
import sys
import tempfile

settings = json.load(sys.stdin)
mail = {'SMTP_USER','SMTP_PASS'}
widget = {'TURNSTILE_SITE_KEY','TURNSTILE_SECRET_KEY'}
allowed = mail | widget | {'SMTP_HOST','SMTP_PORT','MAIL_TO'}
if not settings.keys() <= allowed:
    raise ValueError('Unknown settings')
for pair in [mail, widget]:
    if settings.keys() & pair and not pair <= settings.keys():
        raise ValueError('Incomplete credential pair')
if not settings:
    sys.exit(0)
if widget <= settings.keys():
    for k in widget:
        v = settings[k]
        if not re.fullmatch(r'[A-Za-z0-9_-]{20,128}', v) or re.match(r'[123]x0{15}', v):
            raise ValueError('Invalid or test Turnstile key')
    if len(settings['TURNSTILE_SITE_KEY']) >= len(settings['TURNSTILE_SECRET_KEY']):
        raise ValueError('Check which key is public')
if any(not v.strip() or any(ch in v for ch in "\r\n'\0") for v in settings.values()):
    raise ValueError('Invalid settings')
env = Path('.env')
lines = env.read_text().splitlines() if env.exists() else []
lines = [line for line in lines if line.partition('=')[0].strip() not in settings]
lines.extend(f"{k}='{v}'" for k,v in settings.items())
with tempfile.NamedTemporaryFile(mode='w', dir='.',delete=False) as f:
    f.write('\n'.join(lines)+'\n')
os.replace(f.name,env)
