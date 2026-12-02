"""Authenticated trip-expense CRUD and one planned cost per saved place."""

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import (
    ExpenseNotFoundError, InvalidExpenseDateError, PlaceNotFoundError, TripNotFoundError,
)
from app.db.session import get_db
from app.dependencies import get_current_user
from app.models.user import User
from app.schemas.expense import ExpenseCreate, ExpenseResponse, ExpenseUpdate, PlaceExpenseSave
from app.services.expense import ExpenseService

router = APIRouter()
CurrentUser = Annotated[User, Depends(get_current_user)]
DbSession = Annotated[AsyncSession, Depends(get_db)]


def to_http_error(exc: Exception) -> HTTPException:
    if isinstance(exc, (ExpenseNotFoundError, PlaceNotFoundError, TripNotFoundError)):
        return HTTPException(status.HTTP_404_NOT_FOUND, "Поездка, место или расход не найдены")
    if isinstance(exc, InvalidExpenseDateError):
        return HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT,
                             "Дата расхода должна попадать в даты поездки")
    if isinstance(exc, ValueError):
        return HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, str(exc))
    raise exc


@router.get("/{trip_id}/expenses", response_model=list[ExpenseResponse])
async def list_expenses(trip_id: UUID, current_user: CurrentUser, db: DbSession):
    try:
        return await ExpenseService(db).list_for_trip(current_user.id, trip_id)
    except TripNotFoundError as exc:
        raise to_http_error(exc) from exc


@router.post("/{trip_id}/expenses", response_model=ExpenseResponse,
             status_code=status.HTTP_201_CREATED)
async def create_expense(trip_id: UUID, data: ExpenseCreate,
                         current_user: CurrentUser, db: DbSession):
    try:
        return await ExpenseService(db).create(current_user.id, trip_id, data)
    except (TripNotFoundError, InvalidExpenseDateError, ValueError) as exc:
        raise to_http_error(exc) from exc


@router.get("/{trip_id}/expenses/{expense_id}", response_model=ExpenseResponse)
async def get_expense(trip_id: UUID, expense_id: UUID,
                      current_user: CurrentUser, db: DbSession):
    try:
        return await ExpenseService(db).get(current_user.id, trip_id, expense_id)
    except (TripNotFoundError, ExpenseNotFoundError) as exc:
        raise to_http_error(exc) from exc


@router.patch("/{trip_id}/expenses/{expense_id}", response_model=ExpenseResponse)
async def update_expense(trip_id: UUID, expense_id: UUID, data: ExpenseUpdate,
                         current_user: CurrentUser, db: DbSession):
    try:
        return await ExpenseService(db).update(current_user.id, trip_id, expense_id, data)
    except (TripNotFoundError, ExpenseNotFoundError, InvalidExpenseDateError, ValueError) as exc:
        raise to_http_error(exc) from exc


@router.delete("/{trip_id}/expenses/{expense_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_expense(trip_id: UUID, expense_id: UUID,
                         current_user: CurrentUser, db: DbSession):
    try:
        await ExpenseService(db).delete(current_user.id, trip_id, expense_id)
    except (TripNotFoundError, ExpenseNotFoundError) as exc:
        raise to_http_error(exc) from exc


@router.put("/{trip_id}/places/{place_id}/expense", response_model=ExpenseResponse)
async def save_place_expense(trip_id: UUID, place_id: UUID, data: PlaceExpenseSave,
                             current_user: CurrentUser, db: DbSession):
    try:
        return await ExpenseService(db).save_place(current_user.id, trip_id, place_id, data)
    except (TripNotFoundError, PlaceNotFoundError, ValueError) as exc:
        raise to_http_error(exc) from exc
