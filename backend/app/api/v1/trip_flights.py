from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import (
    InvalidFlightTimesError, InvalidFlightDateError, SavedFlightNotFoundError, TripNotFoundError,
)
from app.db.session import get_db
from app.dependencies import get_current_user
from app.models.user import User
from app.schemas.trip_flight import TripFlightCreate, TripFlightResponse, TripFlightUpdate
from app.services.trip_flight import TripFlightService

router = APIRouter()
CurrentUser = Annotated[User, Depends(get_current_user)]
DbSession = Annotated[AsyncSession, Depends(get_db)]


def error_response(exc: Exception) -> HTTPException:
    if isinstance(exc, (TripNotFoundError, SavedFlightNotFoundError)):
        return HTTPException(status.HTTP_404_NOT_FOUND, "Поездка или перелёт не найдены")
    if isinstance(exc, InvalidFlightTimesError):
        return HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT,
                             "Время прибытия должно быть позже времени вылета")
    if isinstance(exc, InvalidFlightDateError):
        return HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY,
                             "Дата вылета (UTC) должна входить в период поездки")
    raise exc


@router.post("/{trip_id}/flights", response_model=TripFlightResponse,
             status_code=status.HTTP_201_CREATED)
async def create_flight(trip_id: UUID, data: TripFlightCreate,
                        current_user: CurrentUser, db: DbSession):
    try:
        return await TripFlightService(db).create(current_user.id, trip_id, data)
    except (TripNotFoundError, InvalidFlightDateError) as exc:
        raise error_response(exc) from exc


@router.get("/{trip_id}/flights", response_model=list[TripFlightResponse])
async def list_flights(trip_id: UUID, current_user: CurrentUser, db: DbSession):
    try:
        return await TripFlightService(db).list_for_trip(current_user.id, trip_id)
    except TripNotFoundError as exc:
        raise error_response(exc) from exc


@router.get("/{trip_id}/flights/{flight_id}", response_model=TripFlightResponse)
async def get_flight(trip_id: UUID, flight_id: UUID,
                     current_user: CurrentUser, db: DbSession):
    try:
        return await TripFlightService(db).get(current_user.id, trip_id, flight_id)
    except SavedFlightNotFoundError as exc:
        raise error_response(exc) from exc


@router.patch("/{trip_id}/flights/{flight_id}", response_model=TripFlightResponse)
async def update_flight(trip_id: UUID, flight_id: UUID, data: TripFlightUpdate,
                        current_user: CurrentUser, db: DbSession):
    try:
        return await TripFlightService(db).update(current_user.id, trip_id, flight_id, data)
    except (TripNotFoundError, SavedFlightNotFoundError,
            InvalidFlightTimesError, InvalidFlightDateError) as exc:
        raise error_response(exc) from exc


@router.delete("/{trip_id}/flights/{flight_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_flight(trip_id: UUID, flight_id: UUID,
                        current_user: CurrentUser, db: DbSession):
    try:
        await TripFlightService(db).delete(current_user.id, trip_id, flight_id)
    except SavedFlightNotFoundError as exc:
        raise error_response(exc) from exc
