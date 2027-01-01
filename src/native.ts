import { App } from '@capacitor/app'
import { Capacitor } from '@capacitor/core'
import { Clipboard } from '@capacitor/clipboard'
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem'
import { Share } from '@capacitor/share'
import { useEffect, useRef } from 'react'

/** true w aplikacji z pliku APK, false w przeglądarce */
export const isNative = Capacitor.isNativePlatform()

export async function copyText(text: string) {
  if (isNative) await Clipboard.write({ string: text })
  else await navigator.clipboard.writeText(text)
}

export async function readText() {
  return isNative ? (await Clipboard.read()).value : navigator.clipboard.readText()
}

/** Zapis kopii: w przeglądarce pobranie pliku, w aplikacji systemowe „Udostępnij” (np. Dysk, Gmail). */
export async function saveFile(name: string, text: string) {
  if (isNative) {
    const { uri } = await Filesystem.writeFile({
      path: name,
      data: text,
      directory: Directory.Cache,
      encoding: Encoding.UTF8,
    })
    try {
      await Share.share({ files: [uri], dialogTitle: 'Zapisz kopię danych' })
    } catch (e) {
      // zamknięcie okna bez wyboru to nie błąd
      if (!/cancel/i.test(e instanceof Error ? e.message : String(e))) throw e
    }
    return
  }
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }))
  a.download = name
  a.click()
  URL.revokeObjectURL(a.href)
}

// Przycisk „wstecz”: obsługuje go ostatnio otwarty element, a gdy nie ma żadnego, aplikacja schodzi w tło.
const backStack: { current: () => void }[] = []

if (isNative) {
  App.addListener('backButton', () => {
    const top = backStack[backStack.length - 1]
    if (top) top.current()
    else App.minimizeApp()
  })
}

export function useBackButton(active: boolean, onBack: () => void) {
  const handler = useRef(onBack)
  useEffect(() => {
    handler.current = onBack
  })
  useEffect(() => {
    if (!active) return
    backStack.push(handler)
    return () => {
      backStack.splice(backStack.indexOf(handler), 1)
    }
  }, [active])
}
