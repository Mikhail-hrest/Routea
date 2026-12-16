"""Read-only, authenticated MOCK search for hotels."""

from typing import Annotated

from fastapi import APIRouter, Depends, Query

from app.dependencies import get_current_user
from app.models.user import User
from app.schemas.hotel_search import HotelSearchQuery, HotelSearchResponse
from app.services.hotel_search import mock_search

router = APIRouter()
CurrentUser = Annotated[User, Depends(get_current_user)]


@router.get("/hotels", response_model=HotelSearchResponse, summary="Поиск тестовых отелей")
async def find_hotels(
    query: Annotated[HotelSearchQuery, Query()],
    current_user: CurrentUser,
) -> HotelSearchResponse:
    return mock_search(query)
