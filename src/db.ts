import Dexie, { type EntityTable } from 'dexie'

export interface Macros {
  kcal: number
  protein: number
  fat: number
  carbs: number
  fiber: number
}

export interface Goals extends Macros {
  id: number
}

export interface Portion {
  name: string
  grams: number
}

export interface Product extends Macros {
  id: number
  name: string
  unit: 'g' | 'ml'
  portions: Portion[]
  /** EAN-8 albo EAN-13; bez indeksu, więc baza nie wymaga nowej wersji */
  barcode?: string
  useCount: number
  lastUsed: number
}

export interface Meal {
  id: number
  date: string
  createdAt: number
}

export interface Entry extends Macros {
  id: number
  mealId: number
  date: string
  productId?: number
  name: string
  /** ilość w g/ml; brak dla szybkiego wpisu */
  grams?: number
  /** wartości na 100 g z chwili dodania; brak dla szybkiego wpisu */
  per100?: Macros
  createdAt: number
}

export const db = new Dexie('licznik-kalorii') as Dexie & {
  goals: EntityTable<Goals, 'id'>
  products: EntityTable<Product, 'id'>
  meals: EntityTable<Meal, 'id'>
  entries: EntityTable<Entry, 'id'>
}

db.version(1).stores({
  goals: 'id',
  products: '++id, name, useCount, lastUsed',
  meals: '++id, date',
  entries: '++id, mealId, date',
})

export const DEFAULT_GOALS: Goals = {
  id: 1,
  kcal: 2200,
  protein: 150,
  fat: 70,
  carbs: 240,
  fiber: 30,
}

export async function exportAll() {
  return {
    app: 'licznik-kalorii',
    version: 1,
    exportedAt: new Date().toISOString(),
    goals: await db.goals.toArray(),
    products: await db.products.toArray(),
    meals: await db.meals.toArray(),
    entries: await db.entries.toArray(),
  }
}

export type ImportFile = Partial<Awaited<ReturnType<typeof exportAll>>> & { app: string; kind?: 'products' }

/** Plik z samymi produktami (kind: 'products') dopisuje je do bazy, pomijając te o tej samej nazwie. */
export async function importProducts(data: ImportFile) {
  const existing = new Set((await db.products.toArray()).map((p) => p.name.trim().toLowerCase()))
  const fresh = (data.products ?? [])
    .filter((p) => !existing.has(p.name.trim().toLowerCase()))
    .map(({ id: _id, ...p }) => p)
  await db.products.bulkAdd(fresh as Product[])
  return { added: fresh.length, skipped: (data.products?.length ?? 0) - fresh.length }
}

export async function importAll(data: ImportFile) {
  if (data?.app !== 'licznik-kalorii') throw new Error('To nie jest plik kopii tej aplikacji.')
  await db.transaction('rw', [db.goals, db.products, db.meals, db.entries], async () => {
    await Promise.all([db.goals.clear(), db.products.clear(), db.meals.clear(), db.entries.clear()])
    await db.goals.bulkAdd(data.goals ?? [])
    await db.products.bulkAdd(data.products ?? [])
    await db.meals.bulkAdd(data.meals ?? [])
    await db.entries.bulkAdd(data.entries ?? [])
  })
}
