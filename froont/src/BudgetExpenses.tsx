import { useEffect, useState, type FormEvent } from 'react'
import type { ExpenseCategoryCode, ExpenseRecord, CreateExpensePayload, UpdateExpensePayload } from './services/frontendApi'
import { formatOfferPrice } from './offerAdapters'

const categories: { value: ExpenseCategoryCode; label: string }[] = [
  { value: 'FOOD', label: 'Питание' },
  { value: 'TRANSPORT', label: 'Транспорт' },
  { value: 'ACCOMMODATION', label: 'Проживание (другое)' },
  { value: 'ENTERTAINMENT', label: 'Развлечения' },
  { value: 'SHOPPING', label: 'Покупки' },
  { value: 'OTHER', label: 'Прочее' },
]

export function PlaceExpenseEditor({
  placeId, title, amount, note, expenseId, currency, busy, onSave, onDelete,
}: {
  placeId: string
  title: string
  amount: number
  note: string
  expenseId?: string
  currency: string
  busy: boolean
  onSave: (placeId: string, amount: number, note: string) => Promise<void>
  onDelete: (expenseId: string) => Promise<void>
}) {
  const [draftAmount, setDraftAmount] = useState(amount > 0 ? String(amount) : '')
  const [draftNote, setDraftNote] = useState(note)
  const [submitting, setSubmitting] = useState(false)
  useEffect(() => { setDraftAmount(amount > 0 ? String(amount) : ''); setDraftNote(note) }, [placeId, amount, note])

  const valid = draftAmount.trim() !== '' && Number.isFinite(Number(draftAmount)) && Number(draftAmount) > 0
  const changed = Number(draftAmount || '0') !== amount || draftNote !== note
  const save = async () => {
    if (!valid || submitting || busy) return
    setSubmitting(true)
    try { await onSave(placeId, Number(draftAmount), draftNote.trim()) }
    catch { /* Parent displays API error and retains the draft. */ }
    finally { setSubmitting(false) }
  }
  const remove = async () => {
    if (!expenseId || submitting || busy) return
    setSubmitting(true)
    try { await onDelete(expenseId) }
    catch { /* Parent displays API error. */ }
    finally { setSubmitting(false) }
  }
  return (
    <div className="place-expense-fields">
      <label><span>Планируемые расходы</span><div className="place-cost-input"><input type="number" min="0" step="0.01" value={draftAmount} placeholder="0" aria-label={`Расходы на ${title}`} onChange={(event) => setDraftAmount(event.target.value)} /><b>{currency}</b></div></label>
      <label><span>Заметка к расходу</span><input type="text" maxLength={255} value={draftNote} placeholder="Например: билет на двоих" aria-label={`Заметка к ${title}`} onChange={(event) => setDraftNote(event.target.value)} /></label>
      <div className="budget-expense-actions">
        <button type="button" className="secondary-action" disabled={!valid || !changed || busy || submitting} onClick={() => void save()}>{submitting ? 'Сохраняем…' : expenseId ? 'Обновить сумму' : 'Сохранить сумму'}</button>
        {expenseId && <button type="button" className="budget-delete-button" disabled={busy || submitting} onClick={() => void remove()}>Убрать расход</button>}
      </div>
    </div>
  )
}

export function ManualExpensesPanel({
  tripId, currency, expenses, busy, onCreate, onUpdate, onDelete,
}: {
  tripId?: string
  currency: string
  expenses: ExpenseRecord[]
  busy: boolean
  onCreate: (payload: CreateExpensePayload) => Promise<void>
  onUpdate: (expenseId: string, payload: UpdateExpensePayload) => Promise<void>
  onDelete: (expenseId: string) => Promise<void>
}) {
  const manual = expenses.filter((item) => item.place_id === null)
  const [description, setDescription] = useState('')
  const [category, setCategory] = useState<ExpenseCategoryCode>('OTHER')
  const [amount, setAmount] = useState('')
  const [date, setDate] = useState('')
  const [editing, setEditing] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  useEffect(() => {
    setDescription(''); setCategory('OTHER'); setAmount(''); setDate(''); setEditing(null)
  }, [tripId])

  const startEdit = (record: ExpenseRecord) => {
    setEditing(record.id)
    setDescription(record.description)
    setCategory(record.category_code as ExpenseCategoryCode)
    setAmount(record.amount)
    setDate(record.expense_date || '')
  }
  const reset = () => { setEditing(null); setDescription(''); setCategory('OTHER'); setAmount(''); setDate('') }
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (busy || saving) return
    setSaving(true)
    try {
      const payload = { category_code: category, description: description.trim(), amount, expense_date: date || null }
      if (editing) await onUpdate(editing, payload)
      else await onCreate(payload)
      reset()
    } catch { /* The parent shows the server error. Keep draft for retry. */ }
    finally { setSaving(false) }
  }
  return (
    <section className="panel budget-manual-expenses">
      <p className="eyebrow">РАСХОДЫ ИЗ POSTGRESQL</p>
      <h3>Дополнительные расходы</h3>
      <p>Питание, транспорт, развлечения и другие затраты в валюте поездки ({currency}). Рейсы и выбранные отели уже учитываются отдельно.</p>
      {manual.length === 0 ? <p>Пока нет дополнительных расходов.</p> : (
        <div className="budget-expenses-list">
          {manual.map((item) => <div className="budget-expense-item" key={item.id}>
            <div><strong>{item.description}</strong><small>{categories.find((c) => c.value === item.category_code)?.label ?? item.category_code}{item.expense_date ? ` · ${item.expense_date}` : ''}</small></div>
            <b>{formatOfferPrice(item.amount, currency)}</b>
            <button type="button" disabled={busy || saving} onClick={() => startEdit(item)}>Изменить</button>
            <button type="button" className="budget-delete-button" disabled={busy || saving} onClick={() => { void onDelete(item.id).catch(() => undefined) }}>Удалить</button>
          </div>)}
        </div>
      )}
      <form className="budget-expense-form" onSubmit={(event) => void submit(event)}>
        <h4>{editing ? 'Изменить расход' : 'Добавить расход'}</h4>
        <label>Описание<input required minLength={1} maxLength={255} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Например: ужин или билеты в музей" /></label>
        <label>Категория<select value={category} onChange={(e) => setCategory(e.target.value as ExpenseCategoryCode)}>{categories.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>
        <label>Сумма ({currency})<input type="number" min="0.01" step="0.01" required value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
        <label>Дата (необязательно)<input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
        <div className="budget-expense-actions">
          <button type="submit" className="primary-action" disabled={!tripId || busy || saving || !description.trim() || !(Number(amount) > 0)}>{saving ? 'Сохраняем…' : editing ? 'Сохранить изменения' : 'Добавить расход'}</button>
          {editing && <button type="button" className="secondary-action" disabled={busy || saving} onClick={reset}>Отмена</button>}
        </div>
      </form>
    </section>
  )
}
