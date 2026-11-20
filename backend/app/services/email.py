import asyncio
import ssl
import smtplib
from email.message import EmailMessage

from app.core.config import settings


def _send_message(message: EmailMessage) -> None:
    context = ssl.create_default_context()
    if settings.smtp_use_tls:
        with smtplib.SMTP_SSL(
            settings.smtp_host,
            settings.smtp_port,
            timeout=10,
            context=context,
        ) as client:
            _authenticate(client)
            client.send_message(message)
        return

    with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=10) as client:
        if settings.smtp_starttls:
            client.starttls(context=context)
        _authenticate(client)
        client.send_message(message)


def _authenticate(client: smtplib.SMTP) -> None:
    if settings.smtp_username:
        password = (
            settings.smtp_password.get_secret_value()
            if settings.smtp_password is not None
            else ""
        )
        client.login(settings.smtp_username, password)


async def send_verification_email(email: str, code: str) -> None:
    message = EmailMessage()
    message["Subject"] = "Код подтверждения Routea"
    message["From"] = settings.smtp_sender
    message["To"] = email
    message.set_content(
        "Здравствуйте!\n\n"
        f"Код подтверждения Routea: {code}\n\n"
        f"Код действует {settings.email_verification_ttl_min} минут. "
        "Если вы не создавали аккаунт, просто проигнорируйте это письмо.\n"
    )
    await asyncio.to_thread(_send_message, message)
