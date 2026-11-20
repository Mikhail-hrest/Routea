from datetime import datetime, timedelta, timezone
from uuid import uuid4 \
                , UUID
import hashlib
import hmac
import logging
import secrets
import smtplib

from jwt.exceptions import InvalidTokenError

from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.security import hash_password \
    , create_access_token \
    , create_refresh_token \
    , hash_refresh_token \
    , verify_password \
    , verify_refresh_token_hash \
    , decode_token

from app.core.exceptions import \
    InvalidCredentialsError \
    , UserAlreadyExistError \
    , UserBlockedError \
    , EmailNotVerifiedError \
    , InvalidRefreshTokenError

from app.models.user import User
from app.models.session import Session
from app.repositories.session import SessionRepository
from app.repositories.user import UserRepository
from app.schemas.auth import RegisterRequest, LoginRequest
from app.services.email import send_verification_email

logger = logging.getLogger(__name__)

class AuthService:
    def __init__(self, db:AsyncSession):
        self.db = db
        self.user_repository = UserRepository(db)
        self.session_repository = SessionRepository(db)

    async def register(
            self
            , data: RegisterRequest
    ) -> tuple[User, bool]:
        email = str(data.email).strip().lower()

        existing_user = await self.user_repository.get_by_email(email)
        if existing_user is not None:
            raise UserAlreadyExistError()

        password = data.password.get_secret_value()
        password_hash = hash_password(password)

        user = User(
            name = data.name
            , email = email
            , password_hash = password_hash
            , email_verified = False
        )
        code = self._issue_email_verification(user)
        self.user_repository.add(user)

        try:
            await self.db.commit()
        except IntegrityError as exc:
            await self.db.rollback()
            if getattr(exc.orig, "sqlstate", None) == "23505":
                raise UserAlreadyExistError() from exc
            raise

        await self.db.refresh(user)

        email_sent = await self._send_verification_code(user.email, code)
        if not email_sent:
            user.email_verification_sent_at = datetime.now(timezone.utc) - timedelta(
                seconds=settings.email_verification_resend_interval_sec + 1
            )
            await self.db.commit()
        return user, email_sent

    @staticmethod
    def _verification_hash(email: str, code: str) -> str:
        secret = settings.email_verification_secret
        key = (
            secret.get_secret_value()
            if secret is not None
            else settings.password_pepper.get_secret_value()
        )
        return hmac.new(
            key.encode("utf-8"),
            f"{email}:{code}".encode("utf-8"),
            hashlib.sha256,
        ).hexdigest()

    def _issue_email_verification(self, user: User) -> str:
        code = f"{secrets.randbelow(1_000_000):06d}"
        now = datetime.now(timezone.utc)
        user.email_verification_code_hash = self._verification_hash(user.email, code)
        user.email_verification_expires_at = now + timedelta(
            minutes=settings.email_verification_ttl_min
        )
        user.email_verification_sent_at = now
        user.email_verification_attempts = 0
        return code

    @staticmethod
    async def _send_verification_code(email: str, code: str) -> bool:
        try:
            await send_verification_email(email, code)
            return True
        except (OSError, smtplib.SMTPException):
            logger.exception("Could not send an email verification message")
            return False

    async def resend_email_verification(self, email: str) -> None:
        normalized_email = email.strip().lower()
        user = await self.user_repository.get_by_email(normalized_email)
        if user is None or user.email_verified:
            return

        now = datetime.now(timezone.utc)
        sent_at = user.email_verification_sent_at
        if sent_at is not None:
            available_at = sent_at + timedelta(
                seconds=settings.email_verification_resend_interval_sec
            )
            if available_at > now:
                return

        code = self._issue_email_verification(user)
        await self.db.commit()
        email_sent = await self._send_verification_code(user.email, code)
        if not email_sent:
            user.email_verification_sent_at = datetime.now(timezone.utc) - timedelta(
                seconds=settings.email_verification_resend_interval_sec + 1
            )
            await self.db.commit()

    async def verify_email(self, email: str, code: str) -> None:
        normalized_email = email.strip().lower()
        user = await self.user_repository.get_by_email(normalized_email)
        invalid_code = ValueError("invalid or expired email verification code")
        if user is None:
            raise invalid_code
        if user.email_verified:
            return

        now = datetime.now(timezone.utc)
        expires_at = user.email_verification_expires_at
        stored_hash = user.email_verification_code_hash
        if (
            stored_hash is None
            or expires_at is None
            or expires_at <= now
            or user.email_verification_attempts >= settings.email_verification_max_attempts
        ):
            raise invalid_code

        expected_hash = self._verification_hash(normalized_email, code)
        if not hmac.compare_digest(stored_hash.strip(), expected_hash):
            user.email_verification_attempts += 1
            if user.email_verification_attempts >= settings.email_verification_max_attempts:
                user.email_verification_code_hash = None
                user.email_verification_expires_at = None
            await self.db.commit()
            raise invalid_code

        user.email_verified = True
        user.email_verification_code_hash = None
        user.email_verification_expires_at = None
        user.email_verification_attempts = 0
        await self.db.commit()

    async def login(self
                    , data: LoginRequest
                    , ip_address: str | None = None
                    , user_agent: str | None = None) -> tuple[str, str]:
        email = str(data.email).strip().lower()
        user = await self.user_repository.get_by_email(email)

        if user is None:
            raise InvalidCredentialsError()

        password = data.password.get_secret_value()

        if not verify_password(password
                               , user.password_hash):
            raise InvalidCredentialsError()

        if user.is_blocked:
            raise UserBlockedError()

        if not user.email_verified:
            raise EmailNotVerifiedError()

        session_id = uuid4()

        expires_at = datetime.now(timezone.utc) + timedelta(days=settings.refresh_token_ttl_days)
        access_token = create_access_token(user.id
                                           , session_id
                                           )

        refresh_token = create_refresh_token(user.id
                                            , session_id
                                            , expires_at
                                            )

        session = Session(
            id=session_id
            , user_id=user.id
            , refresh_token_hash=hash_refresh_token(refresh_token)
            , expires_at=expires_at
            , ip_address=ip_address
            , user_agent=user_agent
        )

        self.session_repository.add(session)
        await self.db.commit()
        return access_token, refresh_token


    async def refresh(self
                      , refresh_token: str)->tuple[str,str]:
        try:
            payload = decode_token(refresh_token)
        except InvalidTokenError as exc:
            raise InvalidRefreshTokenError from exc

        if payload.get("type") != "refresh":
            raise InvalidRefreshTokenError()
        try:
            user_id = UUID(payload["sub"])
            session_id = UUID(payload["sid"])
        except (KeyError, TypeError, ValueError) as exc:
            raise InvalidRefreshTokenError from exc

        session = await self.session_repository.get_by_id(session_id)

        if session is None:
            raise InvalidRefreshTokenError()
        if session.user_id != user_id:
            raise InvalidRefreshTokenError()
        if session.revoked_at is not None:
            raise InvalidRefreshTokenError()
        now = datetime.now(timezone.utc)
        if session.expires_at <= now:
            raise InvalidRefreshTokenError()
        if not verify_refresh_token_hash(refresh_token
                                         , session.refresh_token_hash):
            raise InvalidRefreshTokenError()

        user = await self.user_repository.get_by_id(user_id)

        if user is None:
            raise InvalidRefreshTokenError()
        if user.is_blocked:
            raise UserBlockedError
        if not user.email_verified:
            raise EmailNotVerifiedError()

        new_access_token = create_access_token(user.id
                                               , session.id)
        new_refresh_token = create_refresh_token(user_id
                                                 , session.id
                                                 , session.expires_at)
        session.refresh_token_hash = hash_refresh_token(new_refresh_token)
        session.last_activity_at = now

        await self.db.commit()
        return new_access_token, new_refresh_token

    async def logout(self
                     , refresh_token:str) -> None:
        try:
            payload = decode_token(refresh_token)
        except InvalidTokenError as exc:
            raise InvalidRefreshTokenError() from exc

        if payload.get("type") != "refresh":
            raise InvalidRefreshTokenError()

        try:
            user_id = UUID(payload["sub"])
            session_id = UUID(payload["sid"])

        except (KeyError, TypeError, ValueError) as exc:
            raise InvalidRefreshTokenError() from exc

        session = await self.session_repository.get_by_id(session_id)

        if session is None:
            raise InvalidRefreshTokenError()
        if session.user_id != user_id:
            raise InvalidRefreshTokenError()
        if session.revoked_at is not None:
            return
        if not verify_refresh_token_hash(refresh_token
                                         , session.refresh_token_hash):
            raise InvalidRefreshTokenError()

        now = datetime.now(timezone.utc)

        session.revoked_at = now
        session.revoked_by_user_id = user_id

        await self.db.commit()

