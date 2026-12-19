import type { Macros } from './db'

export const ZERO: Macros = { kcal: 0, protein: 0, fat: 0, carbs: 0, fiber: 0 }

export function scale(per100: Macros, grams: number): Macros {
  const f = grams / 100
  return {
    kcal: per100.kcal * f,
    protein: per100.protein * f,
    fat: per100.fat * f,
    carbs: per100.carbs * f,
    fiber: per100.fiber * f,
  }
}

export function sum(items: Macros[]): Macros {
  return items.reduce(
    (a, b) => ({
      kcal: a.kcal + b.kcal,
      protein: a.protein + b.protein,
      fat: a.fat + b.fat,
      carbs: a.carbs + b.carbs,
      fiber: a.fiber + b.fiber,
    }),
    { ...ZERO },
  )
}

export const pickMacros = (m: Macros): Macros => ({
  kcal: m.kcal,
  protein: m.protein,
  fat: m.fat,
  carbs: m.carbs,
  fiber: m.fiber,
})

export const fmtKcal = (n: number) => Math.round(n).toLocaleString('pl-PL')
export const fmtG = (n: number) =>
  (Math.round(n * 10) / 10).toLocaleString('pl-PL', { maximumFractionDigits: 1 })

/** Liczba z pola tekstowego: akceptuje przecinek. */
export function num(v: unknown): number {
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0
  if (typeof v !== 'string') return 0
  const n = parseFloat(v.replace(',', '.').replace(/[^\d.-]/g, ''))
  return Number.isFinite(n) ? n : 0
}

export const CLAUDE_PROMPT = `Odczytaj tabelę wartości odżywczych z tego zdjęcia.
Odpowiedz wyłącznie jednym obiektem JSON, bez żadnego innego tekstu, w tym formacie:
{"nazwa": "", "kcal": 0, "bialko": 0, "tluszcz": 0, "weglowodany": 0, "blonnik": 0, "jednostka": "g", "opakowanie": null}
Zasady:
- wartości na 100 g (albo na 100 ml dla napojów, wtedy "jednostka": "ml"),
- "kcal" to energia w kcal (nie kJ),
- "weglowodany" to węglowodany ogółem, nie same cukry,
- jeśli błonnika nie ma na etykiecie, wpisz 0,
- "nazwa": krótka nazwa produktu z opakowania (marka + produkt), jeśli ją widać,
- "opakowanie": masa netto opakowania w g/ml, jeśli ją widać, inaczej null.`

export interface ParsedLabel {
  name: string
  unit: 'g' | 'ml'
  macros: Macros
  packageGrams?: number
}

/** Wyciąga dane z odpowiedzi Claude'a (JSON, także w bloku ```). */
export function parseClaudeAnswer(text: string): ParsedLabel {
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start < 0 || end <= start) throw new Error('Nie widzę danych w wklejonym tekście. Wklej całą odpowiedź Claude\u2019a.')
  let obj: Record<string, unknown>
  try {
    obj = JSON.parse(text.slice(start, end + 1))
  } catch {
    throw new Error('Nie udało się odczytać odpowiedzi. Upewnij się, że wklejasz cały tekst od { do }.')
  }
  const pick = (...keys: string[]) => {
    for (const k of keys) if (k in obj) return obj[k]
    return undefined
  }
  const pkg = num(pick('opakowanie', 'opakowanie_g'))
  return {
    name: String(pick('nazwa', 'name') ?? '').trim(),
    unit: String(pick('jednostka', 'unit') ?? 'g').toLowerCase() === 'ml' ? 'ml' : 'g',
    macros: {
      kcal: num(pick('kcal', 'energia')),
      protein: num(pick('bialko', 'białko', 'protein')),
      fat: num(pick('tluszcz', 'tłuszcz', 'fat')),
      carbs: num(pick('weglowodany', 'węglowodany', 'carbs')),
      fiber: num(pick('blonnik', 'błonnik', 'fiber')),
    },
    packageGrams: pkg > 0 ? pkg : undefined,
  }
}

export function todayISO(d = new Date()) {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export function shiftDate(iso: string, days: number) {
  const [y, m, d] = iso.split('-').map(Number)
  return todayISO(new Date(y, m - 1, d + days))
}

export function dateLabel(iso: string) {
  const today = todayISO()
  if (iso === today) return 'Dziś'
  if (iso === shiftDate(today, -1)) return 'Wczoraj'
  if (iso === shiftDate(today, 1)) return 'Jutro'
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString('pl-PL', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  })
}
