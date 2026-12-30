import { useRef, useState } from 'react'
import { resolveBarcode, scanBarcode, type ScanResult } from '../barcode'

export default function ScanButton({ onResult }: { onResult: (r: ScanResult) => void }) {
  const [state, setState] = useState<'idle' | 'scan' | 'search'>('idle')
  const [err, setErr] = useState('')
  const busy = useRef(false)

  const run = async () => {
    if (busy.current) return
    busy.current = true
    setErr('')
    setState('scan')
    try {
      const code = await scanBarcode()
      if (code) {
        setState('search')
        onResult(await resolveBarcode(code))
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e))
    } finally {
      busy.current = false
      setState('idle')
    }
  }

  return (
    <>
      <button className="scan" onClick={run} disabled={state !== 'idle'}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M3 5v14M7 5v14M10 5v14M14 5v14M17 5v14M21 5v14" />
        </svg>
        {state === 'search' ? 'Szukam produktu…' : 'Skanuj kod kreskowy'}
      </button>
      {err && <p className="error">{err}</p>}
    </>
  )
}
