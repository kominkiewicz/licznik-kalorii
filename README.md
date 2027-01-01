# Licznik kalorii

Prosta aplikacja (PWA) na telefon z Androidem do liczenia kalorii, białka, tłuszczu, węglowodanów i błonnika z własnej bazy produktów.

- Dane są tylko w telefonie (IndexedDB). Kopię robisz w Ustawieniach → Eksportuj kopię.
- Skaner kodów kreskowych szuka produktu najpierw we własnej bazie, a potem w [Open Food Facts](https://world.openfoodfacts.org) (dane na licencji ODbL). Zapisany produkt ma kod, więc następnym razem działa bez internetu.
- Produkty można dodać ze zdjęcia etykiety przez czat z Claude'em: aplikacja daje polecenie do skopiowania, a odpowiedź wklejasz z powrotem.

## Uruchomienie lokalne

```
npm install
npm run dev
```

Każdy push na `main` publikuje aplikację na GitHub Pages (`.github/workflows/deploy.yml`).

## Aplikacja na Androida (APK)

Te same ekrany opakowane w [Capacitor](https://capacitorjs.com/). Wszystkie pliki są w APK, więc aplikacja działa bez internetu. Dane ma osobne od wersji w przeglądarce: przenosi się je przez Eksportuj kopię → Wczytaj kopię.

- `npm run build:android` buduje stronę i kopiuje ją do projektu `android/` (potrzebny Node 24).
- Workflow „Aplikacja na Androida” buduje APK i sprawdza je na emulatorze (`scripts/android-smoke.mjs`).
- `app-release-unsigned.apk` z tego workflow trzeba podpisać, zawsze tym samym kluczem, bo inaczej telefon nie przyjmie aktualizacji. Klucza nie wolno dodawać do repozytorium:

```
zipalign -f -p 4 app-release-unsigned.apk kalorie.apk
apksigner sign --ks <klucz.jks> kalorie.apk
```
