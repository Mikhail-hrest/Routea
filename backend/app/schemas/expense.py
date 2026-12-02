"""Strict input contracts for budget records.

All manually entered amounts are denominated in the trip's currency;
flight and hotel quotes remain in their own provider currencies.
"""

from datetime import date, datetime
from decimal import Decimal
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator

CategoryCode = Literal[
    "TRANSPORT", "ACCOMMODATION", "FOOD", "ENTERTAINMENT", "SHOPPING", "OTHER"
]
Description = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=255)]
Amount = Annotated[Decimal, Field(gt=0, max_digits=12, decimal_places=2, allow_inf_nan=False)]


class ExpenseCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    category_code: CategoryCode
    description: Description
    amount: Amount
    expense_date: date | None = None


class ExpenseUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    category_code: CategoryCode | None = None
    description: Description | None = None
    amount: Amount | None = None
    expense_date: date | None = None

    @model_validator(mode="after")
    def no_null_for_required(self):
        for field in {"category_code", "description", "amount"} & self.model_fields_set:
            if getattr(self, field) is None:
                raise ValueError(f"Поле '{field}' не может быть null")
        return self


class PlaceExpenseSave(BaseModel):
    model_config = ConfigDict(extra="forbid")

    amount: Amount
    note: Annotated[str, StringConstraints(strip_whitespace=True, max_length=255)] = ""


class ExpenseResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    trip_id: UUID
    place_id: UUID | None
    category_code: str
    description: str
    amount: Decimal
    currency: str
    expense_date: date | None
    created_at: datetime
    updated_at: datetime
