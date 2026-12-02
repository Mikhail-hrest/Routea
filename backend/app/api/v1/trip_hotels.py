from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import (
    InvalidHotelStayError, SavedHotelNotFoundError, TripNotFoundError,
)
from app.db.session import get_db
from app.dependencies import get_current_user
from app.models.user import User
from app.schemas.trip_hotel import TripHotelCreate, TripHotelResponse, TripHotelUpdate
from app.services.trip_hotel import TripHotelService

router = APIRouter()
CurrentUser = Annotated[User, Depends(get_current_user)]
DbSession = Annotated[AsyncSession, Depends(get_db)]


def error_response(exc: Exception) -> HTTPException:
    if isinstance(exc, (TripNotFoundError, SavedHotelNotFoundError)):
        return HTTPException(status.HTTP_404_NOT_FOUND, "Поездка или отель не найдены")
    if isinstance(exc, InvalidHotelStayError):
        return HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT,
                             "Проживание должно укладываться в даты поездки")
    raise exc


@router.post("/{trip_id}/hotels", response_model=TripHotelResponse,
             status_code=status.HTTP_201_CREATED)
async def create_hotel(trip_id: UUID, data: TripHotelCreate,
                       current_user: CurrentUser, db: DbSession):
    try:
        return await TripHotelService(db).create(current_user.id, trip_id, data)
    except (TripNotFoundError, InvalidHotelStayError) as exc:
        raise error_response(exc) from exc


@router.get("/{trip_id}/hotels", response_model=list[TripHotelResponse])
async def list_hotels(trip_id: UUID, current_user: CurrentUser, db: DbSession):
    try:
        return await TripHotelService(db).list_for_trip(current_user.id, trip_id)
    except TripNotFoundError as exc:
        raise error_response(exc) from exc


@router.get("/{trip_id}/hotels/{hotel_id}", response_model=TripHotelResponse)
async def get_hotel(trip_id: UUID, hotel_id: UUID,
                    current_user: CurrentUser, db: DbSession):
    try:
        return await TripHotelService(db).get(current_user.id, trip_id, hotel_id)
    except SavedHotelNotFoundError as exc:
        raise error_response(exc) from exc


@router.patch("/{trip_id}/hotels/{hotel_id}", response_model=TripHotelResponse)
async def update_hotel(trip_id: UUID, hotel_id: UUID, data: TripHotelUpdate,
                       current_user: CurrentUser, db: DbSession):
    try:
        return await TripHotelService(db).update(current_user.id, trip_id, hotel_id, data)
    except (SavedHotelNotFoundError, TripNotFoundError, InvalidHotelStayError) as exc:
        raise error_response(exc) from exc


@router.delete("/{trip_id}/hotels/{hotel_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_hotel(trip_id: UUID, hotel_id: UUID,
                       current_user: CurrentUser, db: DbSession):
    try:
        await TripHotelService(db).delete(current_user.id, trip_id, hotel_id)
    except SavedHotelNotFoundError as exc:
        raise error_response(exc) from exc
