import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import type { ProductDraft } from '../barcode'
import ProductForm from '../components/ProductForm'
import ScanButton from '../components/ScanButton'
import { db, type Product } from '../db'
import { fmtG, fmtKcal } from '../nutrition'

export function useSortedProducts(query: string) {
  return useLiveQuery(async () => {
    const all = await db.products.toArray()
    const q = query.trim().toLowerCase()
    return all
      .filter((p) => !q || p.name.toLowerCase().includes(q))
      .sort((a, b) => b.useCount - a.useCount || b.lastUsed - a.lastUsed || a.name.localeCompare(b.name, 'pl'))
  }, [query])
}

export function ProductLine({ p, onClick }: { p: Product; onClick: () => void }) {
  return (
    <button className="list-item" onClick={onClick}>
      <div className="li-main">
        <strong>{p.name}</strong>
        <small>
          B {fmtG(p.protein)} · T {fmtG(p.fat)} · W {fmtG(p.carbs)}
          {p.fiber ? ` · Bł ${fmtG(p.fiber)}` : ''} / 100 {p.unit}
        </small>
      </div>
      <span className="li-kcal">{fmtKcal(p.kcal)} kcal</span>
    </button>
  )
}

export default function ProductsView() {
  const [query, setQuery] = useState('')
  const products = useSortedProducts(query)
  const [editing, setEditing] = useState<{ product?: Product; draft?: ProductDraft } | null>(null)

  return (
    <div className="page">
      <h1>Produkty</h1>
      <ScanButton onResult={setEditing} />
      <div className="row">
        <input className="search" placeholder="Szukaj…" value={query} onChange={(e) => setQuery(e.target.value)} />
        <button className="primary" onClick={() => setEditing({})}>
          + Nowy
        </button>
      </div>
      {products && products.length === 0 && (
        <p className="empty">
          {query ? 'Nic nie znaleziono.' : 'Baza jest pusta. Dodaj pierwszy produkt, np. ze zdjęcia etykiety.'}
        </p>
      )}
      <div className="list">
        {products?.map((p) => (
          <ProductLine key={p.id} p={p} onClick={() => setEditing({ product: p })} />
        ))}
      </div>
      {editing && <ProductForm {...editing} onClose={() => setEditing(null)} />}
    </div>
  )
}
