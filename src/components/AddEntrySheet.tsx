import { useState } from 'react'
import type { ProductDraft } from '../barcode'
import { db, type Product } from '../db'
import { fmtG, fmtKcal, num, pickMacros, scale } from '../nutrition'
import { ProductLine, useSortedProducts } from '../views/ProductsView'
import NumField from './NumField'
import ProductForm from './ProductForm'
import ScanButton from './ScanButton'
import Sheet from './Sheet'

export default function AddEntrySheet({
  mealId,
  date,
  mealLabel,
  onClose,
}: {
  mealId: number
  date: string
  mealLabel: string
  onClose: () => void
}) {
  const [mode, setMode] = useState<'list' | 'quick'>('list')
  const [query, setQuery] = useState('')
  const products = useSortedProducts(query)
  const [picked, setPicked] = useState<Product | null>(null)
  const [creating, setCreating] = useState<ProductDraft | true | null>(null)

  if (creating)
    return (
      <ProductForm
        draft={creating === true ? undefined : creating}
        onClose={() => setCreating(null)}
        onSaved={(p) => setPicked(p)}
      />
    )

  if (picked)
    return (
      <AmountSheet
        product={picked}
        title={`${mealLabel}: ${picked.name}`}
        onBack={() => setPicked(null)}
        onSave={async (grams) => {
          const per100 = pickMacros(picked)
          await db.entries.add({
            mealId,
            date,
            productId: picked.id,
            name: picked.name,
            grams,
            per100,
            ...scale(per100, grams),
            createdAt: Date.now(),
          } as never)
          await db.products.update(picked.id, {
            useCount: (picked.useCount ?? 0) + 1,
            lastUsed: Date.now(),
          })
          onClose()
        }}
      />
    )

  return (
    <Sheet title={`Dodaj do: ${mealLabel}`} onClose={onClose}>
      <div className="seg">
        <button className={mode === 'list' ? 'on' : ''} onClick={() => setMode('list')}>
          Z bazy
        </button>
        <button className={mode === 'quick' ? 'on' : ''} onClick={() => setMode('quick')}>
          Szybki wpis
        </button>
      </div>
      {mode === 'list' ? (
        <>
          <ScanButton onResult={(r) => ('product' in r ? setPicked(r.product) : setCreating(r.draft))} />
          <div className="row">
            <input className="search" placeholder="Szukaj…" value={query} onChange={(e) => setQuery(e.target.value)} />
            <button onClick={() => setCreating(true)}>+ Nowy</button>
          </div>
          {products && products.length === 0 && (
            <p className="empty">{query ? 'Nic nie znaleziono.' : 'Brak produktów. Dodaj pierwszy przyciskiem „+ Nowy”.'}</p>
          )}
          <div className="list">
            {products?.map((p) => (
              <ProductLine key={p.id} p={p} onClick={() => setPicked(p)} />
            ))}
          </div>
        </>
      ) : (
        <QuickEntry
          onSave={async (name, m) => {
            await db.entries.add({ mealId, date, name, ...m, createdAt: Date.now() } as never)
            onClose()
          }}
        />
      )}
    </Sheet>
  )
}

export function AmountSheet({
  product,
  title,
  initialGrams,
  onBack,
  onSave,
  onDelete,
}: {
  product: Pick<Product, 'kcal' | 'protein' | 'fat' | 'carbs' | 'fiber' | 'unit' | 'portions'>
  title: string
  initialGrams?: number
  onBack: () => void
  onSave: (grams: number) => void
  onDelete?: () => void
}) {
  const [grams, setGrams] = useState(initialGrams ? String(initialGrams) : '')
  const g = num(grams)
  const m = scale(product, g)
  const unit = product.unit ?? 'g'
  return (
    <Sheet title={title} onClose={onBack}>
      <NumField label="Ilość" value={grams} onChange={setGrams} suffix={unit} autoFocus />
      {product.portions?.length > 0 && (
        <div className="chips">
          {product.portions.map((p) => (
            <span key={p.name} className="chip-group">
              {[1, 2, 3].map((n) => (
                <button key={n} className="chip" onClick={() => setGrams(String(Math.round(p.grams * n * 10) / 10))}>
                  {n > 1 ? `${n}× ` : ''}
                  {p.name}
                </button>
              ))}
            </span>
          ))}
        </div>
      )}
      <div className="preview">
        <strong>{fmtKcal(m.kcal)} kcal</strong>
        <span>
          B {fmtG(m.protein)} · T {fmtG(m.fat)} · W {fmtG(m.carbs)} · Bł {fmtG(m.fiber)} g
        </span>
      </div>
      <div className="actions">
        {onDelete && (
          <button className="danger" onClick={onDelete}>
            Usuń
          </button>
        )}
        <button className="primary wide" disabled={g <= 0} onClick={() => onSave(g)}>
          Zapisz
        </button>
      </div>
    </Sheet>
  )
}

export function QuickEntry({
  initial,
  onSave,
  onDelete,
}: {
  initial?: { name: string; kcal: number; protein: number; fat: number; carbs: number; fiber: number }
  onSave: (name: string, m: { kcal: number; protein: number; fat: number; carbs: number; fiber: number }) => void
  onDelete?: () => void
}) {
  const s = (n?: number) => (n ? String(Math.round(n * 10) / 10) : '')
  const [name, setName] = useState(initial?.name ?? '')
  const [kcal, setKcal] = useState(s(initial?.kcal))
  const [protein, setProtein] = useState(s(initial?.protein))
  const [fat, setFat] = useState(s(initial?.fat))
  const [carbs, setCarbs] = useState(s(initial?.carbs))
  const [fiber, setFiber] = useState(s(initial?.fiber))
  return (
    <>
      <p className="hint">Dla rzeczy spoza bazy, np. „ciastko w pracy”. Wystarczą nazwa i kalorie.</p>
      <label className="field">
        <span>Nazwa</span>
        <div className="field-input">
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="np. obiad na mieście" />
        </div>
      </label>
      <div className="grid2">
        <NumField label="Kalorie" value={kcal} onChange={setKcal} suffix="kcal" />
        <NumField label="Białko" value={protein} onChange={setProtein} suffix="g" />
        <NumField label="Tłuszcz" value={fat} onChange={setFat} suffix="g" />
        <NumField label="Węglowodany" value={carbs} onChange={setCarbs} suffix="g" />
        <NumField label="Błonnik" value={fiber} onChange={setFiber} suffix="g" />
      </div>
      <div className="actions">
        {onDelete && (
          <button className="danger" onClick={onDelete}>
            Usuń
          </button>
        )}
        <button
          className="primary wide"
          disabled={!name.trim() || num(kcal) <= 0}
          onClick={() =>
            onSave(name.trim(), {
              kcal: num(kcal),
              protein: num(protein),
              fat: num(fat),
              carbs: num(carbs),
              fiber: num(fiber),
            })
          }
        >
          Zapisz
        </button>
      </div>
    </>
  )
}
