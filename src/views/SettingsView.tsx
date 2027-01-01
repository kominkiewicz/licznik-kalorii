import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useRef, useState } from 'react'
import NumField from '../components/NumField'
import { db, DEFAULT_GOALS, exportAll, importAll, importProducts, type Goals } from '../db'
import { isNative, saveFile } from '../native'
import { fmtG, num, todayISO } from '../nutrition'

const KCAL_PER_G = { protein: 4, fat: 9, carbs: 4 } as const
type MacroKey = keyof typeof KCAL_PER_G

const toForm = (g: Goals): Record<string, string> => ({
  kcal: String(g.kcal),
  protein: String(g.protein),
  fat: String(g.fat),
  carbs: String(g.carbs),
  fiber: String(g.fiber),
})

export default function SettingsView() {
  // null = brak zapisanych celów (pierwsze uruchomienie), undefined = jeszcze się wczytuje
  const goals = useLiveQuery(async () => (await db.goals.get(1)) ?? null)
  const [mode, setMode] = useState<'g' | '%'>('g')
  const [form, setForm] = useState<Record<string, string> | null>(null)
  const [saved, setSaved] = useState(false)
  const [persisted, setPersisted] = useState<boolean | null>(null)
  const [msg, setMsg] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    navigator.storage?.persisted?.().then(setPersisted)
  }, [])

  useEffect(() => {
    if (goals === undefined || form) return
    setForm(toForm(goals ?? DEFAULT_GOALS))
  }, [goals, form])

  if (!form) return null

  const kcal = num(form.kcal)
  const toPct = (k: MacroKey, grams: number) => (kcal > 0 ? (grams * KCAL_PER_G[k] * 100) / kcal : 0)
  const toGrams = (k: MacroKey, pct: number) => (kcal * pct) / 100 / KCAL_PER_G[k]

  const switchMode = (m: 'g' | '%') => {
    if (m === mode) return
    const next = { ...form }
    for (const k of Object.keys(KCAL_PER_G) as MacroKey[]) {
      const v = num(form[k])
      next[k] = fmtG(m === '%' ? toPct(k, v) : toGrams(k, v)).replace(/\s/g, '')
    }
    setForm(next)
    setMode(m)
  }

  const gramsOf = (k: MacroKey) => (mode === 'g' ? num(form[k]) : toGrams(k, num(form[k])))
  const macroKcal = (Object.keys(KCAL_PER_G) as MacroKey[]).reduce(
    (s, k) => s + gramsOf(k) * KCAL_PER_G[k],
    0,
  )

  const save = async () => {
    await db.goals.put({
      id: 1,
      kcal,
      protein: Math.round(gramsOf('protein')),
      fat: Math.round(gramsOf('fat')),
      carbs: Math.round(gramsOf('carbs')),
      fiber: num(form.fiber),
    })
    setSaved(true)
    setTimeout(() => setSaved(false), 1500)
  }

  const set = (k: string) => (v: string) => setForm({ ...form, [k]: v })

  const doExport = async () => {
    try {
      const data = await exportAll()
      await saveFile(`licznik-kalorii-${todayISO()}.json`, JSON.stringify(data, null, 1))
    } catch {
      setMsg('Nie udało się zapisać kopii.')
    }
  }

  const doImport = async (file: File) => {
    try {
      const data = JSON.parse(await file.text())
      if (data?.app !== 'licznik-kalorii') throw new Error('To nie jest plik kopii tej aplikacji.')
      if (data.kind === 'products') {
        const r = await importProducts(data)
        setMsg(`Dodano ${r.added} produktów${r.skipped ? `, pominięto ${r.skipped} już istniejących` : ''}.`)
        return
      }
      if (!confirm('Import zastąpi wszystkie obecne dane danymi z pliku. Kontynuować?')) return
      await importAll(data)
      // prosto z bazy: `goals` ma tu jeszcze wartość sprzed importu
      setForm(toForm((await db.goals.get(1)) ?? DEFAULT_GOALS))
      setMode('g')
      setMsg('Dane wczytane z kopii.')
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Nie udało się wczytać pliku.')
    }
  }

  const askPersist = async () => {
    const ok = await navigator.storage?.persist?.()
    setPersisted(!!ok)
  }

  return (
    <div className="page">
      <h1>Ustawienia</h1>

      <section className="card">
        <h2>Cel dzienny</h2>
        <NumField label="Kalorie" value={form.kcal} onChange={set('kcal')} suffix="kcal" />
        <div className="seg">
          <button className={mode === 'g' ? 'on' : ''} onClick={() => switchMode('g')}>
            gramy
          </button>
          <button className={mode === '%' ? 'on' : ''} onClick={() => switchMode('%')}>
            % kalorii
          </button>
        </div>
        <div className="grid3">
          <NumField label="Białko" value={form.protein} onChange={set('protein')} suffix={mode} />
          <NumField label="Tłuszcz" value={form.fat} onChange={set('fat')} suffix={mode} />
          <NumField label="Węglowodany" value={form.carbs} onChange={set('carbs')} suffix={mode} />
        </div>
        <p className="hint">
          {mode === 'g'
            ? `Makro daje ${Math.round(macroKcal)} kcal (cel: ${Math.round(kcal)} kcal).`
            : `Białko ${fmtG(gramsOf('protein'))} g · tłuszcz ${fmtG(gramsOf('fat'))} g · węglowodany ${fmtG(gramsOf('carbs'))} g`}
        </p>
        <NumField label="Błonnik" value={form.fiber} onChange={set('fiber')} suffix="g" />
        <button className="primary wide" onClick={save}>
          {saved ? 'Zapisano ✓' : 'Zapisz cele'}
        </button>
      </section>

      <section className="card">
        <h2>Kopia danych</h2>
        <p className="hint">
          Dane są tylko w tym telefonie. Rób co jakiś czas kopię do pliku, żeby ich nie stracić.
        </p>
        {!isNative && persisted === false && (
          <button className="wide" onClick={askPersist}>
            Poproś o trwałe przechowywanie danych
          </button>
        )}
        {!isNative && persisted && <p className="hint ok">Przeglądarka nie usunie danych sama ✓</p>}
        <div className="row">
          <button className="wide" onClick={doExport}>
            Eksportuj kopię
          </button>
          <button className="wide" onClick={() => fileRef.current?.click()}>
            Wczytaj kopię
          </button>
        </div>
        <input
          ref={fileRef}
          type="file"
          // wybór plików w Androidzie potrafi wyszarzyć .json, więc w aplikacji bez filtra
          accept={isNative ? undefined : 'application/json,.json'}
          hidden
          onChange={(e) => {
            if (e.target.files?.[0]) doImport(e.target.files[0])
            e.target.value = ''
          }}
        />
        {msg && <p className="hint">{msg}</p>}
      </section>
    </div>
  )
}
