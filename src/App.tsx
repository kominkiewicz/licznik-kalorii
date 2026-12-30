import { useState } from 'react'
import { useBackButton } from './native'
import DayView from './views/DayView'
import ProductsView from './views/ProductsView'
import SettingsView from './views/SettingsView'

type Tab = 'day' | 'products' | 'settings'

export default function App() {
  const [tab, setTab] = useState<Tab>('day')
  useBackButton(tab !== 'day', () => setTab('day'))
  return (
    <div className="app">
      <main className="content">
        {tab === 'day' && <DayView />}
        {tab === 'products' && <ProductsView />}
        {tab === 'settings' && <SettingsView />}
      </main>
      <nav className="tabbar">
        <button className={tab === 'day' ? 'active' : ''} onClick={() => setTab('day')}>
          <span className="ico">📅</span>Dzień
        </button>
        <button className={tab === 'products' ? 'active' : ''} onClick={() => setTab('products')}>
          <span className="ico">🥫</span>Produkty
        </button>
        <button className={tab === 'settings' ? 'active' : ''} onClick={() => setTab('settings')}>
          <span className="ico">⚙️</span>Ustawienia
        </button>
      </nav>
    </div>
  )
}
