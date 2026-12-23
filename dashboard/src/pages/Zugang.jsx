import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { Rechtslinks } from '../components/Rahmen'
import { Lock } from 'lucide-react'

// Einladungslink: /zugang#einladung=<Schluessel>&art=invite. Der Schluessel steht hinter dem #,
// wird also nie an einen Server uebertragen, und erst der Klick loest ihn ein (keine Entwertung durch Link-Vorschauen).
export default function Zugang() {
  const navigate = useNavigate()
  const [q] = useState(() => new URLSearchParams(window.location.hash.slice(1)))
  const art = q.get('art') === 'recovery' ? 'recovery' : 'invite'
  const [pw, setPw] = useState(['', ''])
  const [geprueft, setGeprueft] = useState(false)
  const [fehler, setFehler] = useState('')
  const [laeuft, setLaeuft] = useState(false)

  async function senden(e) {
    e.preventDefault(); setFehler('')
    if (pw[0].length < 10) return setFehler('Das Passwort braucht mindestens 10 Zeichen.')
    if (pw[0] !== pw[1]) return setFehler('Die Passwörter stimmen nicht überein.')
    setLaeuft(true)
    if (!geprueft) {
      const { error } = await supabase.auth.verifyOtp({ token_hash: q.get('einladung') || '', type: art })
      if (error) { setLaeuft(false); return setFehler('Dieser Link ist abgelaufen oder wurde schon benutzt. Bitte fordern Sie unter kontakt@nautilus-facility.de einen neuen an.') }
      setGeprueft(true)
      window.history.replaceState(null, '', '/zugang')
    }
    const { error } = await supabase.auth.updateUser({ password: pw[0] })
    setLaeuft(false)
    if (error) return setFehler('Dieses Passwort wird nicht angenommen. Bitte wählen Sie ein anderes, längeres Passwort.')
    navigate('/dashboard/uebersicht', { replace: true })
  }

  return (
    <div className="auth-wrap"><div className="auth-card">
      <div className="auth-brand">
        <img src="/nautilus-logo-transparent.png" alt="Nautilus Facility Cleaning" className="auth-logo-img" />
        <div className="auth-eyebrow">Kundenportal</div>
        <div className="auth-sub">{art === 'invite' ? 'Willkommen. Vergeben Sie Ihr persönliches Passwort.' : 'Neues Passwort vergeben'}</div>
      </div>
      {!q.get('einladung') ? <div className="auth-err">Dieser Link ist unvollständig. Bitte öffnen Sie ihn noch einmal direkt aus unserer Nachricht.</div> : (
        <form onSubmit={senden}>
          {fehler && <div className="auth-err" role="alert">{fehler}</div>}
          {['Passwort', 'Passwort wiederholen'].map((l, i) => (
            <div key={l} style={{ marginTop: i ? 16 : 0 }}>
              <label className="flabel" htmlFor={`z${i}`}>{l}</label>
              <div className="auth-field"><Lock size={17} className="ic" />
                <input id={`z${i}`} type="password" autoComplete="new-password" required className="auth-input" value={pw[i]}
                  placeholder={i ? '' : 'Mindestens 10 Zeichen'} onChange={e => setPw(i ? [pw[0], e.target.value] : [e.target.value, pw[1]])} /></div>
            </div>
          ))}
          <button type="submit" disabled={laeuft} className="auth-btn">{laeuft ? 'Einen Moment …' : 'Speichern und zum Portal'}</button>
        </form>
      )}
      <div className="auth-foot"><Rechtslinks /></div>
    </div></div>
  )
}
