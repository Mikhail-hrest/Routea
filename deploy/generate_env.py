#!/usr/bin/env python3
"""Create new local-only secret values. Never commit the generated file."""
from pathlib import Path
import os
import secrets

root = Path(__file__).resolve().parents[1]
target = root / ".env.production"
if target.exists():
    raise SystemExit(".env.production already exists; not overwriting secrets")

def new_secret():
    return secrets.token_urlsafe(48)

content = "\n".join([
    "# Routea: generated per-server secrets. Do not share or commit.",
    f"ROUTEA_DB_PASSWORD={new_secret()}",
    f"ROUTEA_PASSWORD_PEPPER={new_secret()}",
    f"ROUTEA_JWT_SECRET={new_secret()}",
    f"ROUTEA_EMAIL_VERIFICATION_SECRET={new_secret()}",
    "# Mailpit is local testing only, not real email delivery.",
    "ROUTEA_SMTP_HOST=mailpit",
    "ROUTEA_SMTP_PORT=1025",
    "ROUTEA_SMTP_SENDER=routea@localhost",
    "ROUTEA_SMTP_STARTTLS=false",
    "ROUTEA_SMTP_USE_TLS=false",
    "",
])
fd = os.open(target, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
with os.fdopen(fd, 'w', encoding='utf-8') as file:
    file.write(content)
print("Created .env.production (permissions 0600). Values have not been printed.")
