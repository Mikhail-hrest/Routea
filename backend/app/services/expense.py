"""Trip budget operations. Trip ownership and place ownership are mandatory."""

from datetime import date
from uuid import UUID

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import ExpenseNotFoundError, InvalidExpenseDateError, TripNotFoundError, PlaceNotFoundError
from app.models.expense import Expense
from app.repositories.expense import ExpenseRepository
from app.repositories.trip import TripRepository
from app.schemas.expense import ExpenseCreate, ExpenseUpdate, ExpenseResponse, PlaceExpenseSave


class ExpenseService:
    def __init__(self, db: AsyncSession):
        self.db = db
        self.trips = TripRepository(db)
        self.expenses = ExpenseRepository(db)

    async def _owned_trip(self, user_id: UUID, trip_id: UUID, *, for_update: bool = False):
        if for_update:
            trip = await self.trips.get_for_user(trip_id, user_id, for_update=True)
        else:
            trip = await self.trips.get_for_user(trip_id, user_id)
        if trip is None:
            raise TripNotFoundError()
        return trip

    @staticmethod
    def _check_date(value: date | None, trip) -> None:
        if value is not None and not (trip.start_date <= value <= trip.end_date):
            raise InvalidExpenseDateError()

    @staticmethod
    def _view(expense: Expense, category_code: str, currency: str) -> ExpenseResponse:
        return ExpenseResponse.model_validate({
            "id": expense.id,
            "trip_id": expense.trip_id,
            "place_id": expense.place_id,
            "category_code": category_code,
            "description": expense.description,
            "amount": expense.amount,
            "currency": currency,
            "expense_date": expense.expense_date,
            "created_at": expense.created_at,
            "updated_at": expense.updated_at,
        })

    async def list_for_trip(self, user_id: UUID, trip_id: UUID) -> list[ExpenseResponse]:
        trip = await self._owned_trip(user_id, trip_id)
        items = await self.expenses.list_for_trip(trip_id)
        return [self._view(expense, code, trip.currency) for expense, code in items]

    async def create(self, user_id: UUID, trip_id: UUID, data: ExpenseCreate) -> ExpenseResponse:
        trip = await self._owned_trip(user_id, trip_id, for_update=True)
        self._check_date(data.expense_date, trip)
        category = await self.expenses.category(data.category_code)
        if category is None:
            raise ValueError("Категории расходов не заполнены. Примените миграцию 006.")
        expense = Expense(trip_id=trip_id, category_id=category.id,
                          description=data.description, amount=data.amount,
                          expense_date=data.expense_date)
        self.expenses.add(expense)
        await self.db.commit()
        await self.db.refresh(expense)
        return self._view(expense, data.category_code, trip.currency)

    async def get(self, user_id: UUID, trip_id: UUID, expense_id: UUID) -> ExpenseResponse:
        trip = await self._owned_trip(user_id, trip_id)
        row = await self.expenses.get_owned(user_id, trip_id, expense_id)
        if row is None:
            raise ExpenseNotFoundError()
        expense, code = row
        return self._view(expense, code, trip.currency)

    async def update(self, user_id: UUID, trip_id: UUID,
                     expense_id: UUID, data: ExpenseUpdate) -> ExpenseResponse:
        trip = await self._owned_trip(user_id, trip_id, for_update=True)
        row = await self.expenses.get_owned(user_id, trip_id, expense_id)
        if row is None:
            raise ExpenseNotFoundError()
        expense, code = row
        if expense.place_id is not None:
            raise ExpenseNotFoundError()  # place-linked expenses are changed through /places/{id}/expense
        changes = data.model_dump(exclude_unset=True)
        self._check_date(changes.get("expense_date", expense.expense_date), trip)
        if "category_code" in changes:
            category = await self.expenses.category(changes.pop("category_code"))
            if category is None:
                raise ValueError("Категория расходов не найдена")
            expense.category_id = category.id
            code = category.code
        for key, value in changes.items():
            setattr(expense, key, value)
        if data.model_fields_set:
            await self.db.commit()
            await self.db.refresh(expense)
        return self._view(expense, code, trip.currency)

    async def delete(self, user_id: UUID, trip_id: UUID, expense_id: UUID) -> None:
        await self._owned_trip(user_id, trip_id)
        row = await self.expenses.get_owned(user_id, trip_id, expense_id)
        if row is None:
            raise ExpenseNotFoundError()
        await self.expenses.delete(row[0])
        await self.db.commit()

    async def save_place(self, user_id: UUID, trip_id: UUID,
                         place_id: UUID, data: PlaceExpenseSave) -> ExpenseResponse:
        trip = await self._owned_trip(user_id, trip_id, for_update=True)
        place_day = await self.expenses.owned_place_day(user_id, trip_id, place_id)
        if place_day is None:
            raise PlaceNotFoundError()
        place, day_date = place_day
        expense = await self.expenses.get_for_place(trip_id, place_id)
        description = data.note or f"Посещение: {place.name}"[:255]
        if expense is None:
            category = await self.expenses.category("ENTERTAINMENT")
            if category is None:
                raise ValueError("Категории расходов не заполнены. Примените миграцию 006.")
            expense = Expense(trip_id=trip_id, place_id=place_id,
                              category_id=category.id, description=description,
                              amount=data.amount, expense_date=day_date)
            self.expenses.add(expense)
        else:
            expense.description = description
            expense.amount = data.amount
            expense.expense_date = day_date
        await self.db.commit()
        await self.db.refresh(expense)
        return self._view(expense, "ENTERTAINMENT", trip.currency)
