"""Expense queries; ownership is checked at the service boundary and for row lookup."""

from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.expense import Expense
from app.models.expense_category import ExpenseCategory
from app.models.place import Place
from app.models.trip import Trip
from app.models.trip_day import TripDay


class ExpenseRepository:
    def __init__(self, db: AsyncSession):
        self.db = db

    async def category(self, code: str) -> ExpenseCategory | None:
        result = await self.db.execute(select(ExpenseCategory).where(ExpenseCategory.code == code))
        return result.scalar_one_or_none()

    async def list_for_trip(self, trip_id: UUID) -> list[tuple[Expense, str]]:
        result = await self.db.execute(
            select(Expense, ExpenseCategory.code)
            .join(ExpenseCategory, Expense.category_id == ExpenseCategory.id)
            .where(Expense.trip_id == trip_id)
            .order_by(Expense.created_at.desc(), Expense.id.desc())
        )
        return list(result.all())

    async def get_owned(self, user_id: UUID, trip_id: UUID, expense_id: UUID) -> tuple[Expense, str] | None:
        result = await self.db.execute(
            select(Expense, ExpenseCategory.code)
            .join(ExpenseCategory, Expense.category_id == ExpenseCategory.id)
            .join(Trip, Trip.id == Expense.trip_id)
            .where(Expense.id == expense_id, Expense.trip_id == trip_id, Trip.user_id == user_id)
        )
        return result.one_or_none()

    async def get_for_place(self, trip_id: UUID, place_id: UUID) -> Expense | None:
        result = await self.db.execute(
            select(Expense).where(Expense.trip_id == trip_id, Expense.place_id == place_id)
        )
        return result.scalar_one_or_none()

    async def owned_place_day(self, user_id: UUID, trip_id: UUID, place_id: UUID):
        result = await self.db.execute(
            select(Place, TripDay.day_date)
            .join(TripDay, Place.trip_day_id == TripDay.id)
            .join(Trip, Trip.id == TripDay.trip_id)
            .where(Place.id == place_id, TripDay.trip_id == trip_id, Trip.user_id == user_id)
        )
        return result.one_or_none()

    def add(self, expense: Expense) -> None:
        self.db.add(expense)

    async def delete(self, expense: Expense) -> None:
        await self.db.delete(expense)

    async def any_outside_range(self, trip_id: UUID, start, end) -> bool:
        result = await self.db.execute(
            select(Expense.id)
            .where(Expense.trip_id == trip_id, Expense.expense_date.is_not(None))
            .where((Expense.expense_date < start) | (Expense.expense_date > end))
            .limit(1)
        )
        return result.scalar_one_or_none() is not None

    async def any_for_trip(self, trip_id: UUID) -> bool:
        result = await self.db.execute(
            select(Expense.id).where(Expense.trip_id == trip_id).limit(1)
        )
        return result.scalar_one_or_none() is not None
