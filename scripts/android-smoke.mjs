// Sprawdza aplikację na podłączonym emulatorze: node scripts/android-smoke.mjs <plik.apk> <katalog na zrzuty>
import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const [apk, out] = process.argv.slice(2)
const PKG = 'io.github.kominkiewicz.licznikkalorii'
mkdirSync(out, { recursive: true })
const adbRaw = (...a) => execFileSync('adb', a, { maxBuffer: 1 << 26 })
const adb = (...a) => adbRaw(...a).toString()
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const shot = (name) => writeFileSync(join(out, `${name}.png`), adbRaw('exec-out', 'screencap', '-p'))
const ok = (cond, what) => {
  if (!cond) throw new Error(`NIE DZIAŁA: ${what}`)
  console.log(`OK: ${what}`)
}
async function until(what, fn, ms = 40000) {
  const end = Date.now() + ms
  let last
  while (Date.now() < end) {
    try {
      const v = await fn()
      if (v) return v
    } catch (e) {
      last = e
    }
    await sleep(500)
  }
  throw new Error(`Brak: ${what}${last ? ` (${last.message})` : ''}`)
}

let ws
let seq = 0
async function connect() {
  ws?.close()
  const pid = await until('proces aplikacji', () => adb('shell', 'pidof', PKG).trim())
  const target = await until('WebView', async () => {
    adb('forward', 'tcp:9222', `localabstract:webview_devtools_remote_${pid}`)
    return (await (await fetch('http://127.0.0.1:9222/json')).json()).find((t) => t.type === 'page')
  })
  ws = new WebSocket(target.webSocketDebuggerUrl)
  await new Promise((res, rej) => ((ws.onopen = res), (ws.onerror = rej)))
  ws.addEventListener('message', (m) => {
    const d = JSON.parse(m.data)
    if (d.method === 'Runtime.exceptionThrown') console.log('WYJĄTEK:', JSON.stringify(d.params.exceptionDetails).slice(0, 1500))
    if (d.method === 'Runtime.consoleAPICalled' && d.params.type === 'error')
      console.log('KONSOLA:', JSON.stringify(d.params.args).slice(0, 1500))
  })
  ws.send(JSON.stringify({ id: ++seq, method: 'Runtime.enable' }))
  ws.send(JSON.stringify({ id: ++seq, method: 'Page.reload' }))
  await sleep(1500)
}
function js(expression) {
  const id = ++seq
  return new Promise((res, rej) => {
    const timer = setTimeout(() => rej(new Error(`limit czasu: ${expression}`)), 15000)
    const on = (m) => {
      const d = JSON.parse(m.data)
      if (d.id !== id) return
      clearTimeout(timer)
      ws.removeEventListener('message', on)
      const err = d.error ?? d.result.exceptionDetails
      if (err) rej(new Error(JSON.stringify(err)))
      else res(d.result.result.value)
    }
    ws.addEventListener('message', on)
    ws.send(
      JSON.stringify({
        id,
        method: 'Runtime.evaluate',
        params: { expression, awaitPromise: true, returnByValue: true, userGesture: true },
      }),
    )
  })
}
const text = () => js('document.body.innerText')
const click = (label) =>
  until(`przycisk ${label}`, () =>
    js(`(() => { const b = [...document.querySelectorAll('button')].find((b) => b.innerText.includes(${JSON.stringify(label)})); b?.click(); return !!b })()`),
  )
const see = (s) => until(`tekst „${s}”`, async () => (await text()).includes(s))
const launch = () => adb('shell', 'am', 'start', '-W', '-n', `${PKG}/.MainActivity`)
const back = () => adb('shell', 'input', 'keyevent', 'BACK')
const focus = () => adb('shell', 'dumpsys', 'window').split('\n').filter((l) => /mCurrentFocus|mFocusedApp/.test(l)).join(' ')
const ui = () => {
  adb('shell', 'uiautomator', 'dump', '/sdcard/ui.xml')
  return adb('shell', 'cat', '/sdcard/ui.xml')
}
async function center(re) {
  const m = await until(`element ${re}`, () => [...ui().matchAll(/<node [^>]*>/g)].map((x) => x[0]).find((n) => re.test(n)))
  const [, a, b, c, d] = m.match(/bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/).map(Number)
  return [String((a + c) >> 1), String((b + d) >> 1)]
}
const tapNative = async (re) => adb('shell', 'input', 'tap', ...(await center(re)))

const backup = {
  app: 'licznik-kalorii',
  version: 1,
  goals: [{ id: 1, kcal: 2345, protein: 150, fat: 70, carbs: 240, fiber: 30 }],
  products: [{ id: 1, name: 'Skyr testowy', unit: 'g', kcal: 62, protein: 11, fat: 0, carbs: 4, fiber: 0, portions: [], useCount: 0, lastUsed: 0 }],
  meals: [],
  entries: [],
}

try {
  // „aplikacja nie odpowiada” z programu startowego emulatora zasłaniałoby testowane okna
  adb('shell', 'settings', 'put', 'global', 'hide_error_dialogs', '1')
  adb('shell', 'svc', 'wifi', 'disable')
  adb('shell', 'svc', 'data', 'disable')
  adb('install', '-r', apk)
  const file = join(out, 'kopia-test.json')
  writeFileSync(file, JSON.stringify(backup))
  adb('push', file, '/sdcard/Download/kopia-test.json')
  adb('shell', 'am', 'broadcast', '-a', 'android.intent.action.MEDIA_SCANNER_SCAN_FILE', '-d', 'file:///sdcard/Download/kopia-test.json')

  launch()
  await connect()
  await see('Ustawienia')
  await sleep(1500)
  shot('1-start')
  ok(true, 'start bez internetu')

  await click('Ustawienia')
  await click('Wczytaj kopię')
  await until('okno wyboru pliku', () => /documentsui/.test(focus()))
  const fileShown = () => /text="kopia-test\.json"/.test(ui())
  if (!(await until('plik na liście ostatnich', fileShown, 10000).catch(() => false))) {
    await tapNative(/content-desc="Show roots"/)
    await sleep(1000)
    await tapNative(/text="Downloads"/)
    await until('plik w Pobranych', fileShown)
  }
  shot('2-wybor-pliku')
  // na Androidzie 11 samo szybkie dotknięcie nazwy nie zawsze wybiera plik, więc kolejno próbujemy innych sposobów
  const press = (x, y) => adb('shell', 'input', 'swipe', x, y, x, y, '120')
  const ways = {
    'dotknięcie nazwy': () => tapNative(/text="kopia-test\.json"/),
    'dłuższe dotknięcie nazwy': async () => press(...(await center(/text="kopia-test\.json"/))),
    'dotknięcie miniatury': async () => press(...(await center(/resource-id="[^"]*:id\/(thumbnail|icon_mime_lg|icon_mime)"/))),
    klawiatura: () => ['TAB', 'DPAD_DOWN', 'DPAD_DOWN', 'ENTER'].forEach((k) => adb('shell', 'input', 'keyevent', k)),
  }
  for (const [name, pick] of Object.entries(ways)) {
    await pick()
    await sleep(2500)
    const left = !/documentsui/.test(focus())
    console.log(`wybór pliku, ${name}: ${left ? 'zadziałał' : 'bez skutku'}`)
    if (left) break
  }
  ok(!/documentsui/.test(focus()), 'wybór pliku w systemowym oknie')
  await tapNative(/text="OK"/i)
  await see('Dane wczytane z kopii.')
  shot('3-ustawienia')
  ok(await until('cel 2345', () => js(`[...document.querySelectorAll('input')].some((i) => i.value === '2345')`)), 'wczytanie kopii z pliku')

  await click('Eksportuj kopię')
  await until('okno udostępniania', () => /chooser|resolver/i.test(focus()))
  await sleep(1500)
  shot('4-eksport')
  ok(/licznik-kalorii-.*\.json/.test(adb('shell', 'run-as', PKG, 'ls', 'cache')), 'eksport kopii przez „Udostępnij”')
  back()
  await until('powrót do aplikacji', () => focus().includes(PKG) && !/chooser|resolver/i.test(focus()))
  await sleep(1000)
  ok(!(await text()).includes('Nie udało się zapisać kopii'), 'zamknięcie okna udostępniania bez błędu')

  await click('Produkty')
  await see('Skyr testowy')
  await click('Nowy')
  await see('Nowy produkt')
  await click('Kopiuj polecenie')
  await see('Skopiowano.')
  await click('Wklej ze schowka')
  await see('Wypełniono.')
  ok(true, 'kopiowanie i wklejanie przez schowek')
  await sleep(500)
  shot('5-nowy-produkt')
  back()
  await until('zamknięcie arkusza', async () => !(await text()).includes('Nowy produkt'))
  ok((await text()).includes('Skyr testowy'), '„wstecz” zamyka arkusz')

  adb('shell', 'pm', 'grant', PKG, 'android.permission.CAMERA')
  await click('Skanuj kod kreskowy')
  await until('ekran skanera', () => focus().includes('OSBARCScannerActivity'))
  await sleep(3000)
  shot('5-skaner')
  back()
  await until('powrót ze skanera', () => focus().includes('MainActivity'))
  await sleep(1000)
  ok(!/Nie udało się|nie ma dostępu/.test(await text()), 'skaner otwiera się, a „wstecz” go zamyka')
  back()
  await see('Dodaj posiłek')
  ok(true, '„wstecz” wraca na ekran dnia')
  back()
  await until('zejście w tło', () => !focus().includes(PKG))
  ok(true, '„wstecz” na ekranie dnia chowa aplikację')

  adb('shell', 'am', 'force-stop', PKG)
  adb('install', '-r', apk)
  launch()
  await connect()
  await see('Dodaj posiłek')
  await click('Dodaj posiłek')
  await see('Posiłek 1')
  await sleep(500)
  shot('6-dzien')
  await click('Produkty')
  await see('Skyr testowy')
  ok(true, 'dane zostają po zamknięciu i aktualizacji')
  ws.close()
} catch (e) {
  shot('blad')
  console.error(e, focus())
  try {
    console.error('EKRAN:', [...ui().matchAll(/(?:text|content-desc)="([^"]+)"/g)].map((m) => m[1]).join(' | '))
  } catch {}
  console.error(adb('logcat', '-d', '-t', '150', '*:W'))
  process.exit(1)
}
