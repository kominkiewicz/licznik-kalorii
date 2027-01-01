import type {
  CapacitorBarcodeScannerAndroidScanningLibrary,
  CapacitorBarcodeScannerPlugin,
} from '@capacitor/barcode-scanner'
import { registerPlugin } from '@capacitor/core'
import { db, type Macros, type Portion, type Product } from './db'
import { isNative } from './native'

/** Produkt do sprawdzenia w formularzu; brakujące wartości zostają puste. */
export interface ProductDraft {
  barcode: string
  note: string
  name?: string
  unit?: 'g' | 'ml'
  macros?: Partial<Macros>
  portions?: Portion[]
}

export type ScanResult = { product: Product } | { draft: ProductDraft }

const LABELS: Record<keyof Macros, string> = {
  kcal: 'kalorie',
  protein: 'białko',
  fat: 'tłuszcz',
  carbs: 'węglowodany',
  fiber: 'błonnik',
}

/** Cyfry kodu EAN-8/EAN-13/UPC-A w jednej postaci albo null, gdy to nie jest kod produktu. */
export function normalizeBarcode(raw: string): string | null {
  const s = raw.trim()
  if (!/^(\d{8}|\d{12,13})$/.test(s)) return null
  const code = s.length === 12 ? `0${s}` : s
  const digits = [...code].map(Number)
  const check = digits.pop()!
  const total = digits.reverse().reduce((a, d, i) => a + d * (i % 2 ? 1 : 3), 0)
  return (10 - (total % 10)) % 10 === check ? code : null
}

// Bez importu z '@capacitor/barcode-scanner': jego część dla przeglądarki dokłada 370 kB i słabo czyta kody z paskami.
const NativeScanner = registerPlugin<CapacitorBarcodeScannerPlugin>('CapacitorBarcodeScanner')

async function scanNative() {
  const r = await NativeScanner.scanBarcode({
    hint: 17, // wszystkie rodzaje kodów
    scanInstructions: 'Skieruj aparat na kod kreskowy produktu',
    scanButton: false,
    scanText: ' ',
    cameraDirection: 1, // tylny aparat
    scanOrientation: 1, // pionowo
    cancelButtonAccessibilityLabel: 'Anuluj',
    torchButtonOnAccessibilityLabel: 'Wyłącz latarkę',
    torchButtonOffAccessibilityLabel: 'Włącz latarkę',
    vibrateOnScan: true,
    android: { scanningLibrary: 'mlkit' as CapacitorBarcodeScannerAndroidScanningLibrary },
  })
  return r.ScanResult
}

interface Detector {
  detect(source: HTMLVideoElement): Promise<{ rawValue: string }[]>
}

/** Skaner wbudowany w Chrome na Androidzie. */
async function scanWeb(): Promise<string | null> {
  const Detector = (window as { BarcodeDetector?: new (o: { formats: string[] }) => Detector }).BarcodeDetector
  if (!Detector) throw new ScanError('Ta przeglądarka nie ma skanera. Użyj aplikacji Kalorie albo Chrome na telefonie.')
  const detector = new Detector({ formats: ['ean_13', 'ean_8', 'upc_a'] })
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } },
  })
  const box = document.createElement('div')
  box.className = 'scanner'
  const video = document.createElement('video')
  video.playsInline = true
  video.muted = true
  video.srcObject = stream
  const cancel = document.createElement('button')
  cancel.textContent = 'Anuluj'
  let cancelled = false
  cancel.onclick = () => (cancelled = true)
  box.append(video, cancel)
  document.body.append(box)
  try {
    await video.play()
    while (!cancelled) {
      const hit = (await detector.detect(video)).find((c) => normalizeBarcode(c.rawValue))
      if (hit) return hit.rawValue
      await new Promise((r) => setTimeout(r, 150))
    }
    return null
  } finally {
    stream.getTracks().forEach((t) => t.stop())
    box.remove()
  }
}

/** Komunikat do pokazania wprost użytkownikowi. */
class ScanError extends Error {}

/** Otwiera aparat. Zwraca kod albo null, gdy skanowanie anulowano. */
export async function scanBarcode(): Promise<string | null> {
  let text: string | null
  try {
    text = await (isNative ? scanNative() : scanWeb())
  } catch (e) {
    if (e instanceof ScanError) throw e
    const msg = e instanceof Error ? `${e.name} ${e.message}` : String(e)
    if (/cancel/i.test(msg)) return null
    if (/camera access|NotAllowed/i.test(msg))
      throw new Error('Aplikacja nie ma dostępu do aparatu. Włącz go w ustawieniach telefonu.')
    throw new Error('Nie udało się uruchomić skanera.')
  }
  if (text === null) return null
  const code = normalizeBarcode(text)
  if (!code) throw new Error('To nie jest kod kreskowy produktu. Zeskanuj paski z cyframi pod spodem.')
  return code
}

export const findByBarcode = (code: string) => db.products.filter((p) => p.barcode === code).first()

interface OffNutrient {
  value?: number
  source?: string
}

interface OffProduct {
  product_name?: string
  product_name_pl?: string
  brands?: string
  product_quantity?: number | string
  product_quantity_unit?: string
  nutrition?: {
    aggregated_set?: { per?: string; preparation?: string; nutrients?: Record<string, OffNutrient | undefined> }
  }
}

const FIELDS = 'product_name,product_name_pl,brands,product_quantity,product_quantity_unit,nutrition'
const round1 = (n: number) => Math.round(n * 10) / 10

/** null = produktu nie ma w Open Food Facts */
async function fetchOff(code: string): Promise<OffProduct | null> {
  const abort = new AbortController()
  const timer = setTimeout(() => abort.abort(), 15000)
  try {
    const res = await fetch(`https://world.openfoodfacts.org/api/v3.6/product/${code}.json?fields=${FIELDS}`, {
      signal: abort.signal,
    })
    if (res.status === 404) return null
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    return ((await res.json()) as { product?: OffProduct }).product ?? null
  } finally {
    clearTimeout(timer)
  }
}

/** Nazwy w tej samej postaci co w pliku z produktami Lidla: „nazwa (marka)”. */
function offNames(p: OffProduct) {
  const brand = (p.brands ?? '').split(',')[0].trim()
  return [p.product_name_pl, p.product_name]
    .map((n) => (n ?? '').replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .map((n) => (!brand || n.toLowerCase().includes(brand.toLowerCase()) ? n : `${n} (${brand})`))
}

export function draftFromOff(code: string, p: OffProduct): ProductDraft {
  const set = p.nutrition?.aggregated_set
  // wartości po przygotowaniu (np. zupa z proszku) nie pasują do ważenia suchego produktu
  const nutrients = set?.preparation === 'prepared' ? undefined : set?.nutrients
  const get = (key: string, max: number) => {
    const n = nutrients?.[key]
    // „estimate” to zgadywanka z listy składników, nie etykieta (np. błonnik w maśle)
    if (!n || n.source === 'estimate' || typeof n.value !== 'number') return undefined
    return n.value >= 0 && n.value <= max ? n.value : undefined
  }
  const kj = get('energy-kj', 3800)
  const values: Partial<Macros> = {
    kcal: get('energy-kcal', 910) ?? (kj === undefined ? undefined : kj / 4.184),
    protein: get('proteins', 100),
    fat: get('fat', 100),
    carbs: get('carbohydrates', 100),
    fiber: get('fiber', 100),
  }
  const macros: Partial<Macros> = {}
  const missing: string[] = []
  for (const k of Object.keys(LABELS) as (keyof Macros)[]) {
    const v = values[k]
    if (v === undefined) missing.push(LABELS[k])
    else macros[k] = round1(v)
  }

  const unit = set?.per === '100ml' || p.product_quantity_unit === 'ml' ? 'ml' : 'g'
  const size = Number(p.product_quantity)
  const portions = size >= 5 && size <= 5000 ? [{ name: `opakowanie ${round1(size)} ${unit}`, grams: round1(size) }] : []

  let note = 'Dane z Open Food Facts. Porównaj je z etykietą i zapisz.'
  if (missing.length === 5) note = 'W Open Food Facts nie ma wartości odżywczych tego produktu. Uzupełnij je z etykiety.'
  else if (missing.length) note = `Dane z Open Food Facts. Brakuje: ${missing.join(', ')}. Uzupełnij z etykiety.`
  const { kcal, protein, fat, carbs, fiber = 0 } = macros
  if (kcal !== undefined && protein !== undefined && fat !== undefined && carbs !== undefined) {
    const fromMacros = 4 * protein + 9 * fat + 4 * carbs + 2 * fiber
    if (Math.abs(fromMacros - kcal) > Math.max(25, 0.2 * kcal))
      note += ' Uwaga: kalorie nie zgadzają się z makro, więc któraś liczba może być błędna.'
  }
  return { barcode: code, note, name: offNames(p)[0], unit, macros, portions }
}

/** Najpierw własna baza, potem Open Food Facts. */
export async function resolveBarcode(code: string): Promise<ScanResult> {
  const known = await findByBarcode(code)
  if (known) return { product: known }

  let off: OffProduct | null
  try {
    off = await fetchOff(code)
  } catch {
    return {
      draft: {
        barcode: code,
        note: 'Nie udało się pobrać danych z Open Food Facts. Sprawdź internet i zeskanuj ponownie za chwilę albo wpisz dane z etykiety.',
      },
    }
  }
  if (!off)
    return {
      draft: {
        barcode: code,
        note: 'Tego produktu nie ma w Open Food Facts. Dodaj go z etykiety, a następnym razem skaner go rozpozna.',
      },
    }

  const draft = draftFromOff(code, off)
  // produkt wczytany wcześniej z pliku nie ma kodu: dopisz go zamiast tworzyć drugi taki sam
  const names = offNames(off).map((n) => n.toLowerCase())
  const nameRank = (p: Product) => names.indexOf(p.name.trim().toLowerCase())
  const [same] = (await db.products.toArray())
    .filter(
      (p) =>
        !p.barcode &&
        nameRank(p) >= 0 &&
        (['kcal', 'protein', 'fat', 'carbs'] as const).every(
          (k) => draft.macros?.[k] !== undefined && Math.abs(draft.macros[k]! - p[k]) <= 0.5,
        ),
    )
    .sort((a, b) => nameRank(a) - nameRank(b))
  if (same) {
    await db.products.update(same.id, { barcode: code })
    return { product: { ...same, barcode: code } }
  }
  return { draft }
}
