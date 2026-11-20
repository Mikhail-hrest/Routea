from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.session import get_db
from app.dependencies import get_current_user
from app.models.user import User
from app.schemas.user import UserResponse, UserUpdate

router = APIRouter()

@router.get("/me"
            , response_model=UserResponse)
async def get_me(current_user: Annotated[User
                                         , Depends(get_current_user)]):
    return current_user


@router.patch("/me", response_model=UserResponse)
async def update_me(
    data: UserUpdate,
    current_user: Annotated[User, Depends(get_current_user)],
    db: AsyncSession = Depends(get_db),
):
    changes = data.model_dump(exclude_unset=True)
    if not changes:
        return current_user

    email_changed = (
        "email" in changes
        and changes["email"].strip().lower() != current_user.email.lower()
    )

    if "email" in changes:
        existing_user = await db.scalar(
            select(User.id).where(
                func.lower(User.email) == changes["email"],
                User.id != current_user.id,
            )
        )
        if existing_user is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Аккаунт с таким email уже существует.",
            )

    for field, value in changes.items():
        setattr(current_user, field, value)

    if email_changed:
        current_user.email_verified = False
        current_user.email_verification_code_hash = None
        current_user.email_verification_expires_at = None
        current_user.email_verification_sent_at = None
        current_user.email_verification_attempts = 0

    try:
        await db.commit()
    except IntegrityError as exc:
        await db.rollback()
        if getattr(exc.orig, "sqlstate", None) == "23505":
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Аккаунт с таким email уже существует.",
            ) from exc
        raise

    await db.refresh(current_user)
    return current_user
