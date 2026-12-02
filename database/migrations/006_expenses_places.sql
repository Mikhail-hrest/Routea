-- Adds a one-to-one planned cost to saved route places.
-- Run ONCE in the same routea database where 001_initial.sql was applied.
BEGIN;

ALTER TABLE public.expenses
    ADD COLUMN place_id UUID NULL;

ALTER TABLE public.expenses
    ADD CONSTRAINT fk_expenses_place
    FOREIGN KEY (place_id) REFERENCES public.places(id) ON DELETE CASCADE;

CREATE UNIQUE INDEX uq_expenses_place_id
    ON public.expenses(place_id)
    WHERE place_id IS NOT NULL;

-- The categories table was created in 001_initial.sql; seed rows were optional.
-- Keep the existing category meanings if users already populated the table.
INSERT INTO public.expense_categories (id, code, name)
VALUES
    (1, 'TRANSPORT', 'Транспорт'),
    (2, 'ACCOMMODATION', 'Проживание'),
    (3, 'FOOD', 'Питание'),
    (4, 'ENTERTAINMENT', 'Развлечения'),
    (5, 'SHOPPING', 'Покупки'),
    (6, 'OTHER', 'Прочее')
ON CONFLICT (id) DO NOTHING;

COMMIT;
