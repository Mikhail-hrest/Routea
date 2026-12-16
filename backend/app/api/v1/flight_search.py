
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status

from app.dependencies import get_current_user
from app.models.user import User
from app.schemas.flight_search import FlightSearchQuery, FlightSearchResponse
from app.services.flight_search import (
    FlightProviderError,
    FlightSearchConfigurationError,
    search_flights,
)

router = APIRouter()
CurrentUser = Annotated[User, Depends(get_current_user)]


@router.get("/flights", response_model=FlightSearchResponse, summary="Поиск тестовых авиабилетов")
async def find_flights(
    query: Annotated[FlightSearchQuery, Depends()],
    current_user: CurrentUser,
) -> FlightSearchResponse:
    try:
        return await search_flights(query)
    except FlightSearchConfigurationError as exc:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc
    except FlightProviderError as exc:
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, detail=str(exc)) from exc
