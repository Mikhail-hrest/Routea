from pathlib import Path
from typing import Literal
from pydantic_settings import BaseSettings, SettingsConfigDict
from pydantic import SecretStr

# parents[] = {core, app, backend, Routea} => Routea = parents[3]
BASE_DIR = Path(__file__).resolve().parents[3]
ENV_FILE = BASE_DIR/".env"

# Settings(BaseSettings) предназначен для конфигурации приложения
class Settings(BaseSettings):
    db_host: str
    db_port: int = 5432
    db_name: str
    db_user: str
    db_password: str

    password_pepper: SecretStr

    jwt_secret: SecretStr
    cookie_secure: bool = False  # True behind HTTPS; False for local HTTP
    jwt_algorithm: str="HS256"
    access_token_ttl_min: int = 15
    refresh_token_ttl_days: int = 30
    jwt_issuer: str = "routea"
    jwt_audience: str = "routea-client"

    smtp_host: str = "localhost"
    smtp_port: int = 1025
    smtp_username: str | None = None
    smtp_password: SecretStr | None = None
    smtp_sender: str = "routea@localhost"
    smtp_starttls: bool = False
    smtp_use_tls: bool = False
    email_verification_secret: SecretStr | None = None
    email_verification_ttl_min: int = 10
    email_verification_resend_interval_sec: int = 60
    email_verification_max_attempts: int = 5

    # Flight search is MOCK by default and cannot use live Duffel tokens.
    flight_search_mode: Literal["mock", "duffel_sandbox"] = "mock"
    duffel_test_token: SecretStr | None = None

    model_config = SettingsConfigDict(
        env_file=ENV_FILE
        , env_file_encoding="utf-8"
    )

settings = Settings()
