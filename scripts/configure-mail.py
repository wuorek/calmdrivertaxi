"""Merge supplied SMTP settings into the server's .env without logging values."""
import json
import os
from pathlib import Path
import sys
import tempfile

settings = json.load(sys.stdin)
allowed = {'SMTP_HOST','SMTP_PORT','SMTP_USER','SMTP_PASS','MAIL_TO'}
if not settings.keys() <= allowed or not all(settings.get(k) for k in ('SMTP_USER','SMTP_PASS')):
    raise ValueError('Incomplete mail configuration')
if any(not v.strip() or any(ch in v for ch in "\r\n'\0") for v in settings.values()):
    raise ValueError('Invalid mail settings')
env = Path('.env')
lines = env.read_text().splitlines() if env.exists() else []
lines = [line for line in lines if line.partition('=')[0].strip() not in settings]
lines.extend(f"{k}='{v}'" for k,v in settings.items())
with tempfile.NamedTemporaryFile(mode='w', dir='.',delete=False) as f:
    f.write('\n'.join(lines)+'\n')
os.replace(f.name,env)
