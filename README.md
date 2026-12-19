# Licznik kalorii

Prosta aplikacja (PWA) na telefon z Androidem do liczenia kalorii, białka, tłuszczu, węglowodanów i błonnika z własnej bazy produktów.

- Dane są tylko w telefonie (IndexedDB). Kopię robisz w Ustawieniach → Eksportuj kopię.
- Produkty można dodać ze zdjęcia etykiety przez czat z Claude'em: aplikacja daje polecenie do skopiowania, a odpowiedź wklejasz z powrotem.

## Uruchomienie lokalne

```
npm install
npm run dev
```

Każdy push na `main` publikuje aplikację na GitHub Pages (`.github/workflows/deploy.yml`).
