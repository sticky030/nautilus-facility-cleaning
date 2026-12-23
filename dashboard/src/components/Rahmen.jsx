import { useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { LayoutGrid, FileText, AlertTriangle, BarChart3, Building2, Settings, LogOut, ShieldCheck } from 'lucide-react'

const NAV = [
  { key: 'uebersicht', label: 'Übersicht', icon: LayoutGrid },
  { key: 'protokolle', label: 'Protokolle', icon: FileText },
  { key: 'hinweise', label: 'Hinweise', icon: AlertTriangle },
  { key: 'berichte', label: 'Berichte', icon: BarChart3 },
  { key: 'objekte', label: 'Objekte', icon: Building2 },
  { key: 'einstellungen', label: 'Einstellungen', icon: Settings },
]

// Seitenrahmen: Navigation links (am Handy oben) plus Inhalt
export default function Rahmen({ kunde, isAdmin, ansicht, offen = 0, children }) {
  const navigate = useNavigate()
  const nav = useRef(null)
  useEffect(() => {   // am Handy den aktiven Punkt der Leiste ins Bild holen
    const an = nav.current?.querySelector('.active')
    if (an) nav.current.scrollLeft = an.offsetLeft - 60
  }, [ansicht])
  async function abmelden() {
    await supabase.auth.signOut()
    navigate('/login')
  }
  return (
    <div className="app">
      <aside className="side">
        <div className="side-brand">
          <img src="/nautilus-logo-transparent.png" alt="" className="side-logo" />
          <div>
            <div className="side-name">Nautilus Portal</div>
            <div className="side-user">{kunde?.ansprechpartner || kunde?.name || (isAdmin ? 'Verwaltung' : 'Ihr Konto')}</div>
            <div className="side-role">{[kunde?.funktion, kunde?.ansprechpartner ? kunde?.name : null].filter(Boolean).join(' · ')}</div>
          </div>
        </div>
        <nav ref={nav} className="side-nav" aria-label="Hauptnavigation">
          {NAV.map(({ key, label, icon: Icon }) => (
            <button key={key} className={`nav-item${ansicht === key ? ' active' : ''}`} aria-current={ansicht === key ? 'page' : undefined}
              onClick={() => navigate(`/dashboard/${key}`)}>
              <Icon />{label}
              {key === 'hinweise' && offen > 0 && <span className="nav-badge">{offen}</span>}
            </button>
          ))}
          {isAdmin && (
            <button className={`nav-item admin${ansicht === 'admin' ? ' active' : ''}`} onClick={() => navigate('/admin')}><ShieldCheck />Verwaltung</button>
          )}
          <button className="nav-item logout" onClick={abmelden}><LogOut />Abmelden</button>
        </nav>
      </aside>
      <main className="main">{children}<Rechtslinks /></main>
    </div>
  )
}

export function Kopf({ titel, unter, rechts }) {
  return (
    <div className="head">
      <div><h1>{titel}</h1>{unter && <p className="head-sub">{unter}</p>}</div>
      {rechts && <div className="head-meta">{rechts}</div>}
    </div>
  )
}

export const Laden = () => <div className="laden"><div className="spin" /></div>
export const Leer = ({ children }) => <div className="empty">{children}</div>
export function Meldung({ text, fehler }) {
  return text ? <div className={`meldung${fehler ? ' fehler' : ''}`} role={fehler ? 'alert' : 'status'}>{text}</div> : null
}

export const Rechtslinks = () => (
  <p className="recht"><a href="https://nautilus-facility.de/impressum/" target="_blank" rel="noopener noreferrer">Impressum</a><a href="https://nautilus-facility.de/datenschutz/" target="_blank" rel="noopener noreferrer">Datenschutz</a></p>
)
