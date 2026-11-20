"""Admin-only user listing and account blocking."""

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.session import get_db
from app.dependencies import get_current_user
from app.models.user import User
from app.schemas.user import UserBlockUpdate, UserResponse

router = APIRouter()
CurrentUser = Annotated[User, Depends(get_current_user)]
DbSession = Annotated[AsyncSession, Depends(get_db)]


def require_admin(user: User) -> None:
    if user.role != "ADMIN":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Для этого действия нужны права администратора.",
        )


@router.get("/users", response_model=list[UserResponse])
async def list_users(current_user: CurrentUser, db: DbSession):
    require_admin(current_user)
    result = await db.scalars(select(User).order_by(User.created_at.desc()))
    return result.all()


@router.patch("/users/{user_id}/block", response_model=UserResponse)
async def set_user_blocked(
    user_id: UUID,
    data: UserBlockUpdate,
    current_user: CurrentUser,
    db: DbSession,
):
    require_admin(current_user)
    if user_id == current_user.id and data.is_blocked:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Нельзя заблокировать собственную учётную запись.",
        )

    user = await db.get(User, user_id)
    if user is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Пользователь не найден.")

    user.is_blocked = data.is_blocked
    await db.commit()
    await db.refresh(user)
    return user
