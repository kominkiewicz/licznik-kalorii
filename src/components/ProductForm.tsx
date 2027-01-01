import { useState } from 'react'
import { db, type Portion, type Product } from '../db'
import { copyText, readText } from '../native'
import { CLAUDE_PROMPT, num, parseClaudeAnswer } from '../nutrition'
import NumField from './NumField'
import Sheet from './Sheet'

type Draft = {
  name: string
  unit: 'g' | 'ml'
  kcal: string
  protein: string
  fat: string
  carbs: string
  fiber: string
  portions: { name: string; grams: string }[]
}

const fromProduct = (p?: Product): Draft => ({
  name: p?.name ?? '',
  unit: p?.unit ?? 'g',
  kcal: p ? String(p.kcal) : '',
  protein: p ? String(p.protein) : '',
  fat: p ? String(p.fat) : '',
  carbs: p ? String(p.carbs) : '',
  fiber: p ? String(p.fiber) : '',
  portions: (p?.portions ?? []).map((x) => ({ name: x.name, grams: String(x.grams) })),
})

export default function ProductForm({
  product,
  onClose,
  onSaved,
}: {
  product?: Product
  onClose: () => void
  onSaved?: (p: Product) => void
}) {
  const [d, setD] = useState<Draft>(fromProduct(product))
  const [answer, setAnswer] = useState('')
  const [info, setInfo] = useState('')
  const [err, setErr] = useState('')
  const [showClaude, setShowClaude] = useState(!product)

  const set = <K extends keyof Draft>(k: K) => (v: Draft[K]) => setD({ ...d, [k]: v })

  const copyPrompt = async () => {
    try {
      await copyText(CLAUDE_PROMPT)
      setInfo('Skopiowano. Otwórz czat z Claude\u2019em, dodaj zdjęcie etykiety i wklej polecenie.')
    } catch {
      setInfo('Nie udało się skopiować automatycznie. Zaznacz tekst polecenia poniżej i skopiuj go ręcznie.')
    }
  }

  const pasteFromClipboard = async () => {
    try {
      const t = await readText()
      setAnswer(t)
      fill(t)
    } catch {
      setErr('Brak dostępu do schowka. Wklej odpowiedź ręcznie w pole poniżej.')
    }
  }

  const fill = (text = answer) => {
    setErr('')
    try {
      const r = parseClaudeAnswer(text)
      const portions = [...d.portions]
      if (r.packageGrams && !portions.some((p) => p.name === 'opakowanie'))
        portions.push({ name: 'opakowanie', grams: String(r.packageGrams) })
      setD({
        ...d,
        name: r.name || d.name,
        unit: r.unit,
        kcal: String(r.macros.kcal),
        protein: String(r.macros.protein),
        fat: String(r.macros.fat),
        carbs: String(r.macros.carbs),
        fiber: String(r.macros.fiber),
        portions,
      })
      setInfo('Wypełniono. Sprawdź wartości z etykietą i zapisz.')
      setShowClaude(false)
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e))
    }
  }

  const save = async () => {
    if (!d.name.trim()) {
      setErr('Podaj nazwę produktu.')
      return
    }
    const portions: Portion[] = d.portions
      .filter((p) => p.name.trim() && num(p.grams) > 0)
      .map((p) => ({ name: p.name.trim(), grams: num(p.grams) }))
    const data = {
      name: d.name.trim(),
      unit: d.unit,
      kcal: num(d.kcal),
      protein: num(d.protein),
      fat: num(d.fat),
      carbs: num(d.carbs),
      fiber: num(d.fiber),
      portions,
    }
    let saved: Product
    if (product) {
      await db.products.update(product.id, data)
      saved = { ...product, ...data }
    } else {
      const id = await db.products.add({ ...data, useCount: 0, lastUsed: 0 } as Product)
      saved = { ...data, id: id as number, useCount: 0, lastUsed: 0 }
    }
    onSaved?.(saved)
    onClose()
  }

  const remove = async () => {
    if (!product) return
    if (!confirm(`Usunąć „${product.name}”? Wpisy w dzienniku zostaną.`)) return
    await db.products.delete(product.id)
    onClose()
  }

  const setPortion = (i: number, key: 'name' | 'grams', v: string) =>
    set('portions')(d.portions.map((p, j) => (j === i ? { ...p, [key]: v } : p)))

  return (
    <Sheet title={product ? 'Edytuj produkt' : 'Nowy produkt'} onClose={onClose}>
      <section className="claude-box">
        <button className="link" onClick={() => setShowClaude(!showClaude)}>
          📷 Odczytaj etykietę przez Claude’a {showClaude ? '▲' : '▼'}
        </button>
        {showClaude && (
          <>
            <ol className="steps">
              <li>
                <button className="primary" onClick={copyPrompt}>
                  Kopiuj polecenie
                </button>
              </li>
              <li>W czacie z Claude’em zrób zdjęcie tabeli wartości odżywczych i wklej polecenie.</li>
              <li>Skopiuj odpowiedź Claude’a i wklej ją tutaj:</li>
            </ol>
            <div className="row">
              <button className="wide" onClick={pasteFromClipboard}>
                Wklej ze schowka
              </button>
            </div>
            <textarea
              rows={3}
              placeholder='…albo wklej ręcznie, np. {"nazwa": "Skyr naturalny", "kcal": 62, …}'
              value={answer}
              onChange={(e) => setAnswer(e.target.value)}
            />
            {answer && (
              <button className="wide" onClick={() => fill()}>
                Wypełnij formularz
              </button>
            )}
            <details>
              <summary>Pokaż treść polecenia</summary>
              <pre className="prompt">{CLAUDE_PROMPT}</pre>
            </details>
          </>
        )}
        {info && <p className="hint ok">{info}</p>}
      </section>

      {err && <p className="error">{err}</p>}

      <label className="field">
        <span>Nazwa</span>
        <div className="field-input">
          <input value={d.name} onChange={(e) => set('name')(e.target.value)} placeholder="np. Ryż (suchy)" />
        </div>
      </label>

      <div className="seg">
        <button className={d.unit === 'g' ? 'on' : ''} onClick={() => set('unit')('g')}>
          na 100 g
        </button>
        <button className={d.unit === 'ml' ? 'on' : ''} onClick={() => set('unit')('ml')}>
          na 100 ml
        </button>
      </div>

      <div className="grid2">
        <NumField label="Kalorie" value={d.kcal} onChange={set('kcal')} suffix="kcal" />
        <NumField label="Białko" value={d.protein} onChange={set('protein')} suffix="g" />
        <NumField label="Tłuszcz" value={d.fat} onChange={set('fat')} suffix="g" />
        <NumField label="Węglowodany" value={d.carbs} onChange={set('carbs')} suffix="g" />
        <NumField label="Błonnik" value={d.fiber} onChange={set('fiber')} suffix="g" />
      </div>

      <h3>Porcje</h3>
      <p className="hint">Np. „1 jajko = 60 g”, „kromka = 35 g”, żeby nie ważyć.</p>
      {d.portions.map((p, i) => (
        <div className="portion-row" key={i}>
          <input value={p.name} placeholder="nazwa" onChange={(e) => setPortion(i, 'name', e.target.value)} />
          <input
            value={p.grams}
            inputMode="decimal"
            placeholder={d.unit}
            onChange={(e) => setPortion(i, 'grams', e.target.value)}
          />
          <span>{d.unit}</span>
          <button
            className="icon-btn"
            aria-label="Usuń porcję"
            onClick={() => set('portions')(d.portions.filter((_, j) => j !== i))}
          >
            ✕
          </button>
        </div>
      ))}
      <button className="link" onClick={() => set('portions')([...d.portions, { name: '', grams: '' }])}>
        + Dodaj porcję
      </button>

      <div className="actions">
        {product && (
          <button className="danger" onClick={remove}>
            Usuń
          </button>
        )}
        <button className="primary wide" onClick={save}>
          Zapisz produkt
        </button>
      </div>
    </Sheet>
  )
}
