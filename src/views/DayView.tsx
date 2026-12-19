import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import AddEntrySheet, { AmountSheet, QuickEntry } from '../components/AddEntrySheet'
import Sheet from '../components/Sheet'
import { db, DEFAULT_GOALS, type Entry, type Macros, type Meal } from '../db'
import { dateLabel, fmtG, fmtKcal, scale, shiftDate, sum, todayISO } from '../nutrition'

const VIRTUAL = 0

export default function DayView() {
  const [date, setDate] = useState(todayISO())
  const goals = useLiveQuery(() => db.goals.get(1)) ?? DEFAULT_GOALS
  const data = useLiveQuery(async () => {
    const meals = await db.meals.where('date').equals(date).sortBy('createdAt')
    const entries = await db.entries.where('date').equals(date).toArray()
    return { meals, entries }
  }, [date])

  const [adding, setAdding] = useState<{ mealId: number; label: string } | null>(null)
  const [editing, setEditing] = useState<Entry | null>(null)
  const [copying, setCopying] = useState(false)

  if (!data) return null
  const meals: Meal[] = data.meals.length ? data.meals : [{ id: VIRTUAL, date, createdAt: 0 }]
  const byMeal = (id: number) => data.entries.filter((e) => e.mealId === id).sort((a, b) => a.createdAt - b.createdAt)
  const total = sum(data.entries)
  const left = goals.kcal - total.kcal

  const ensureMeal = async (m: Meal) =>
    m.id === VIRTUAL ? ((await db.meals.add({ date, createdAt: Date.now() } as Meal)) as number) : m.id

  const addMeal = async () => {
    if (!data.meals.length) await db.meals.add({ date, createdAt: Date.now() } as Meal)
    await db.meals.add({ date, createdAt: Date.now() + 1 } as Meal)
  }

  const deleteMeal = async (m: Meal, label: string) => {
    const n = byMeal(m.id).length
    if (n && !confirm(`Usunąć ${label} razem z ${n} wpisami?`)) return
    await db.transaction('rw', db.meals, db.entries, async () => {
      await db.entries.where('mealId').equals(m.id).delete()
      await db.meals.delete(m.id)
    })
  }

  return (
    <div className="page">
      <header className="datebar">
        <button className="icon-btn" onClick={() => setDate(shiftDate(date, -1))} aria-label="Poprzedni dzień">
          ‹
        </button>
        <label className="date-pick">
          <strong>{dateLabel(date)}</strong>
          <input type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} />
        </label>
        <button className="icon-btn" onClick={() => setDate(shiftDate(date, 1))} aria-label="Następny dzień">
          ›
        </button>
      </header>

      <section className="card summary">
        <div className="kcal-row">
          <div>
            <small>Zjedzone</small>
            <strong>{fmtKcal(total.kcal)}</strong>
          </div>
          <div className={left < 0 ? 'over' : 'left'}>
            <small>{left < 0 ? 'Ponad cel' : 'Zostało'}</small>
            <strong>{fmtKcal(Math.abs(left))}</strong>
          </div>
          <div>
            <small>Cel</small>
            <strong>{fmtKcal(goals.kcal)}</strong>
          </div>
        </div>
        <Bar value={total.kcal} goal={goals.kcal} />
        <div className="macros">
          <Macro label="Białko" value={total.protein} goal={goals.protein} />
          <Macro label="Tłuszcz" value={total.fat} goal={goals.fat} />
          <Macro label="Węglowodany" value={total.carbs} goal={goals.carbs} />
          <Macro label="Błonnik" value={total.fiber} goal={goals.fiber} />
        </div>
      </section>

      {meals.map((m, i) => {
        const label = `Posiłek ${i + 1}`
        const entries = byMeal(m.id)
        const s = sum(entries)
        return (
          <section className="card meal" key={m.id}>
            <header className="meal-head">
              <h2>{label}</h2>
              <span className="meal-kcal">{fmtKcal(s.kcal)} kcal</span>
              {m.id !== VIRTUAL && meals.length > 1 && (
                <button className="icon-btn small" onClick={() => deleteMeal(m, label)} aria-label={`Usuń ${label}`}>
                  🗑
                </button>
              )}
            </header>
            {entries.length > 0 && (
              <small className="meal-macros">
                B {fmtG(s.protein)} · T {fmtG(s.fat)} · W {fmtG(s.carbs)} · Bł {fmtG(s.fiber)}
              </small>
            )}
            <ul className="entries">
              {entries.map((e) => (
                <li key={e.id}>
                  <button className="entry" onClick={() => setEditing(e)}>
                    <span className="e-name">
                      {e.name}
                      {e.grams ? <small> · {fmtG(e.grams)} g</small> : null}
                    </span>
                    <span className="e-kcal">{fmtKcal(e.kcal)}</span>
                  </button>
                </li>
              ))}
            </ul>
            <button
              className="link"
              onClick={async () => setAdding({ mealId: await ensureMeal(m), label })}
            >
              + Dodaj produkt
            </button>
          </section>
        )
      })}

      <div className="row">
        <button className="wide" onClick={addMeal}>
          + Dodaj posiłek
        </button>
        <button className="wide" onClick={() => setCopying(true)}>
          Kopiuj posiłek…
        </button>
      </div>

      {adding && (
        <AddEntrySheet mealId={adding.mealId} date={date} mealLabel={adding.label} onClose={() => setAdding(null)} />
      )}
      {editing && <EditEntry entry={editing} onClose={() => setEditing(null)} />}
      {copying && (
        <CopyMeal
          targetDate={date}
          targetEmptyMeal={data.meals.length === 1 && byMeal(data.meals[0].id).length === 0 ? data.meals[0].id : null}
          onClose={() => setCopying(false)}
        />
      )}
    </div>
  )
}

function Bar({ value, goal }: { value: number; goal: number }) {
  const pct = goal > 0 ? Math.min(100, (value / goal) * 100) : 0
  return (
    <div className="bar">
      <div className={value > goal && goal > 0 ? 'fill over' : 'fill'} style={{ width: `${pct}%` }} />
    </div>
  )
}

function Macro({ label, value, goal }: { label: string; value: number; goal: number }) {
  return (
    <div className="macro">
      <small>{label}</small>
      <span>
        <strong>{fmtG(value)}</strong> / {fmtG(goal)} g
      </span>
      <Bar value={value} goal={goal} />
    </div>
  )
}

function EditEntry({ entry, onClose }: { entry: Entry; onClose: () => void }) {
  const product = useLiveQuery(
    async () => (entry.productId ? ((await db.products.get(entry.productId)) ?? null) : null),
    [entry.productId],
  )
  const remove = async () => {
    await db.entries.delete(entry.id)
    onClose()
  }
  if (entry.per100 && entry.grams) {
    if (product === undefined) return null
    const per100: Macros = entry.per100
    return (
      <AmountSheet
        product={{ ...per100, unit: product?.unit ?? 'g', portions: product?.portions ?? [] }}
        title={entry.name}
        initialGrams={entry.grams}
        onBack={onClose}
        onDelete={remove}
        onSave={async (grams) => {
          await db.entries.update(entry.id, { grams, ...scale(per100, grams) })
          onClose()
        }}
      />
    )
  }
  return (
    <Sheet title={entry.name} onClose={onClose}>
      <QuickEntry
        initial={entry}
        onDelete={remove}
        onSave={async (name, m) => {
          await db.entries.update(entry.id, { name, ...m })
          onClose()
        }}
      />
    </Sheet>
  )
}

function CopyMeal({
  targetDate,
  targetEmptyMeal,
  onClose,
}: {
  targetDate: string
  targetEmptyMeal: number | null
  onClose: () => void
}) {
  const [from, setFrom] = useState(shiftDate(targetDate, -1))
  const src = useLiveQuery(async () => {
    const meals = await db.meals.where('date').equals(from).sortBy('createdAt')
    const entries = await db.entries.where('date').equals(from).toArray()
    return meals
      .map((m, i) => ({ m, label: `Posiłek ${i + 1}`, entries: entries.filter((e) => e.mealId === m.id) }))
      .filter((x) => x.entries.length > 0)
  }, [from])

  const copy = async (entries: Entry[]) => {
    await db.transaction('rw', db.meals, db.entries, async () => {
      let mealId = targetEmptyMeal
      // dzień bez posiłków albo z pustym Posiłkiem 1: kopia trafia tam; inaczej powstaje nowy posiłek
      if (mealId === null)
        mealId = (await db.meals.add({ date: targetDate, createdAt: Date.now() } as Meal)) as number
      const now = Date.now()
      await db.entries.bulkAdd(
        entries.map(({ id: _id, ...e }, i) => ({ ...e, mealId: mealId!, date: targetDate, createdAt: now + i })) as never,
      )
    })
    onClose()
  }

  return (
    <Sheet title="Kopiuj posiłek" onClose={onClose}>
      <div className="datebar">
        <button className="icon-btn" onClick={() => setFrom(shiftDate(from, -1))}>
          ‹
        </button>
        <label className="date-pick">
          <strong>{dateLabel(from)}</strong>
          <input type="date" value={from} onChange={(e) => e.target.value && setFrom(e.target.value)} />
        </label>
        <button className="icon-btn" onClick={() => setFrom(shiftDate(from, 1))}>
          ›
        </button>
      </div>
      {src && src.length === 0 && <p className="empty">Tego dnia nie ma posiłków z wpisami.</p>}
      <div className="list">
        {src?.map(({ m, label, entries }) => (
          <button key={m.id} className="list-item" onClick={() => copy(entries)}>
            <div className="li-main">
              <strong>{label}</strong>
              <small>{entries.map((e) => e.name).join(', ')}</small>
            </div>
            <span className="li-kcal">{fmtKcal(sum(entries).kcal)} kcal</span>
          </button>
        ))}
      </div>
    </Sheet>
  )
}
