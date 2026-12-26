import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams, Navigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import Rahmen, { Kopf, Laden, Leer, Meldung } from '../components/Rahmen'
import { EinsatzTabelle } from '../components/Listen'
import { ladeKunde, kundeMerken, uebersichtsZeilen, einsaetze, letztesProtokoll, naechsterTermin, offeneHinweise } from '../lib/kundendaten'
import { gebietVon, leistungVon } from '../lib/konstanten'
import { wann, uhr, heuteISO, monatLang, tag } from '../lib/zeit'
import { blobSpeichern } from '../lib/dateien'
import { pdfModul } from '../lib/funktionen'
import { AlertTriangle, Download } from 'lucide-react'

export default function Dashboard({ session, isAdmin }) {
  const { ansicht } = useParams()
  const [d, setD] = useState(null)
  const [fehler, setFehler] = useState('')
  const [stand, setStand] = useState(new Date())

  const laden = useCallback(async () => {
    try { setD(await ladeKunde({ session, isAdmin })); setStand(new Date()); setFehler('') }
    catch { setFehler('Die Daten sind gerade nicht erreichbar. Bitte laden Sie die Seite neu.') }
  }, [session.user.id, isAdmin])

  useEffect(() => { laden() }, [laden])
  useEffect(() => {   // beim Zurueckkehren in den Tab frische Daten holen
    const f = () => document.visibilityState === 'visible' && laden()
    document.addEventListener('visibilitychange', f)
    return () => document.removeEventListener('visibilitychange', f)
  }, [laden])

  const offen = useMemo(() => offeneHinweise(d?.objekte || []), [d])
  const Ansicht = ANSICHTEN[ansicht]
  if (!Ansicht) return <Navigate to="/dashboard/uebersicht" replace />

  return (
    <Rahmen kunde={d?.kunde} isAdmin={isAdmin} ansicht={ansicht} offen={offen.length}>
      {isAdmin && d?.kunden.length > 0 && (
        <label className="vorschau">Ansicht des Kunden
          <select value={d.kunde?.id || ''} onChange={e => { kundeMerken(e.target.value); setD(null); laden() }} className="field">
            {d.kunden.map(k => <option key={k.id} value={k.id}>{k.name}</option>)}
          </select>
        </label>
      )}
      <Meldung text={fehler} fehler />
      {!d ? (fehler ? null : <Laden />) : !d.kunde
        ? <Leer>Für dieses Konto ist noch kein Kunde hinterlegt. Bitte melden Sie sich unter kontakt@nautilus-facility.de.</Leer>
        : <Ansicht {...d} offen={offen} stand={stand} neuLaden={laden} session={session} isAdmin={isAdmin} />}
    </Rahmen>
  )
}

function Uebersicht({ objekte, offen, stand }) {
  return (
    <>
      <Kopf titel="Aktuelle Objekte" rechts={<>
        <span className={`lage${offen.length ? ' warn' : ''}`}>● {offen.length ? (offen.length === 1 ? '1 offener Hinweis' : `${offen.length} offene Hinweise`) : 'Alle Objekte aktuell'}</span>
        <span>Letzte Aktualisierung: Heute {uhr(stand)} Uhr</span>
      </>} />
      {objekte.length ? <>
        <ObjektKarten objekte={objekte} />
        <EinsatzTabelle zeilen={uebersichtsZeilen(objekte)} leer="Noch keine Einsätze. Nach der ersten Reinigung steht hier das Protokoll." />
      </> : <Leer>Noch keine Objekte hinterlegt.</Leer>}
    </>
  )
}

function ObjektKarten({ objekte, ausfuehrlich }) {
  const navigate = useNavigate()
  return (
    <div className="karten">
      {objekte.map(o => {
        const p = letztesProtokoll(o); const n = naechsterTermin(o)
        const warn = o.status !== 'ok'
        return (
          <button key={o.id} className={`karte${o.status === 'dringend' ? ' rot' : warn ? ' warn' : ''}`} onClick={() => navigate(`/objekt/${o.id}`)}>
            <span className="k-name">{o.name}</span>
            <span className="k-ort">{gebietVon(o)}</span>
            <span className="k-status">
              <i className={`dot ${o.status === 'dringend' ? 'dot-r' : warn ? 'dot-y' : p ? 'dot-g' : 'dot-n'}`} />
              {warn && <AlertTriangle />}
              {o.status === 'dringend' ? 'Dringender Hinweis' : warn ? 'Hinweis gemeldet' : p ? 'Protokoll vorhanden' : 'Noch kein Einsatz'}
            </span>
            <span className="k-zeit">{p ? [wann(p.datum, p.zeit_bis || p.zeit_von), o.groesse].filter(Boolean).join(' · ') : n ? `Geplant: ${wann(n.datum, n.zeit)}` : ''}</span>
            {ausfuehrlich && <span className="k-mehr">
              {o.turnus && <>Turnus: <b>{o.turnus}</b><br /></>}
              {n && p && <>Nächster Einsatz: <b>{wann(n.datum, n.zeit)}</b></>}
            </span>}
          </button>
        )
      })}
    </div>
  )
}

function Protokolle({ objekte }) {
  const [objekt, setObjekt] = useState('')
  const zeilen = einsaetze(objekte).filter(e => e.status === 'erledigt' && (!objekt || e.objekt.id === objekt))
    .sort((a, b) => (b.datum + (b.zeit || '')).localeCompare(a.datum + (a.zeit || '')))
  return (
    <>
      <Kopf titel="Protokolle" unter="Nach jeder Reinigung liegt hier das Protokoll als PDF bereit." rechts={objekte.length > 1 && (
        <select className="field schmal" value={objekt} onChange={e => setObjekt(e.target.value)} aria-label="Objekt wählen">
          <option value="">Alle Objekte</option>{objekte.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}
        </select>)} />
      <EinsatzTabelle zeilen={zeilen} mitPdf leer="Noch keine Protokolle vorhanden." />
    </>
  )
}

function Hinweise({ objekte }) {
  const navigate = useNavigate()
  const alle = objekte.flatMap(o => (o.schadensmeldungen || []).map(s => ({ ...s, objekt: o })))
    .sort((a, b) => (a.behoben - b.behoben) || (b.dringend - a.dringend) || b.created_at.localeCompare(a.created_at))
  return (
    <>
      <Kopf titel="Hinweise" unter="Schäden und Auffälligkeiten, die wir bei der Reinigung bemerkt haben." />
      {!alle.length ? <Leer>Keine Hinweise. Alles in Ordnung.</Leer> : (
        <div className="tabelle">
          <div className="zeile kopf" aria-hidden="true"><span>Objekt</span><span>Hinweis</span><span>Gemeldet</span><span>Status</span></div>
          {alle.map(h => (
            <div key={h.id} className="zeile">
              <button className="z-objekt" onClick={() => navigate(`/objekt/${h.objekt.id}?bereich=hinweise`)}>{h.objekt.name}</button>
              <span className="z-leistung">{h.titel}{h.foto_pfade?.length ? <em>{h.foto_pfade.length === 1 ? '1 Foto' : `${h.foto_pfade.length} Fotos`}</em> : null}</span>
              <span className="z-datum">{tag(h.created_at)}</span>
              <span className="z-status"><span className={`pille${h.behoben ? '' : h.dringend ? ' rot' : ' warn'}`}>{h.behoben ? '✓ Behoben' : h.dringend ? 'Dringend' : 'Offen'}</span></span>
            </div>
          ))}
        </div>
      )}
    </>
  )
}

function Berichte({ kunde, objekte }) {
  const alle = einsaetze(objekte)
  const monate = [...new Set([heuteISO().slice(0, 7), ...alle.filter(e => e.status === 'erledigt').map(e => e.datum.slice(0, 7))])].sort().reverse()
  const [monat, setMonat] = useState(monate[0])
  const [laeuft, setLaeuft] = useState(false)
  const imMonat = d => d?.slice(0, 7) === monat
  const hinweise = objekte.flatMap(o => (o.schadensmeldungen || []).map(s => ({ ...s, objekt: o })))
  const zeilen = objekte.map(o => ({
    objekt: o,
    erledigt: alle.filter(e => e.objekt.id === o.id && e.status === 'erledigt' && imMonat(e.datum)),
    entfallen: alle.filter(e => e.objekt.id === o.id && e.status === 'entfallen' && imMonat(e.datum)).length,
    gemeldet: hinweise.filter(h => h.objekt.id === o.id && imMonat(h.created_at)),
  }))
  const summe = {
    erledigt: zeilen.reduce((s, z) => s + z.erledigt.length, 0),
    gemeldet: zeilen.reduce((s, z) => s + z.gemeldet.length, 0),
    behoben: hinweise.filter(h => h.behoben && imMonat(h.behoben_am)).length,
    offen: hinweise.filter(h => !h.behoben).length,
  }
  async function pdf() {
    setLaeuft(true)
    try {
      const { generateBerichtPDF } = await pdfModul()
      blobSpeichern(await generateBerichtPDF({ kunde, monat, zeilen, summe }), `Reinigungsbericht-${monat}.pdf`)
    } catch (e) { alert('Der Bericht konnte nicht erstellt werden: ' + e.message) }
    setLaeuft(false)
  }
  return (
    <>
      <Kopf titel="Berichte" unter="Alle Einsätze eines Monats auf einen Blick, auch als PDF für Ihre Unterlagen." rechts={<>
        <select className="field schmal" value={monat} onChange={e => setMonat(e.target.value)} aria-label="Monat wählen">
          {monate.map(m => <option key={m} value={m}>{monatLang(m)}</option>)}
        </select>
        <button className="btn-c" onClick={pdf} disabled={laeuft || !objekte.length}><Download />{laeuft ? 'Wird erstellt …' : 'Monatsbericht'}</button>
      </>} />
      <div className="kennzahlen">
        <div><b>{summe.erledigt}</b>Reinigungen</div><div><b>{summe.gemeldet}</b>Hinweise gemeldet</div>
        <div><b>{summe.behoben}</b>Hinweise behoben</div><div><b className={summe.offen ? 'gelb' : ''}>{summe.offen}</b>Aktuell offen</div>
      </div>
      <div className="tabelle">
        <div className="zeile kopf" aria-hidden="true"><span>Objekt</span><span>Leistung</span><span>Hinweise</span><span>Reinigungen</span></div>
        {zeilen.map(z => (
          <div key={z.objekt.id} className="zeile">
            <span className="z-objekt">{z.objekt.name}</span><span className="z-leistung">{leistungVon(z.objekt)}</span>
            <span className="z-datum">{z.gemeldet.length === 1 ? '1 Hinweis' : `${z.gemeldet.length} Hinweise`}{z.entfallen ? `, ${z.entfallen} entfallen` : ''}</span>
            <span className="z-status"><span className="pille">{z.erledigt.length} erledigt</span></span>
          </div>
        ))}
      </div>
    </>
  )
}

function Objekte({ objekte }) {
  return <><Kopf titel="Objekte" />{objekte.length ? <ObjektKarten objekte={objekte} ausfuehrlich /> : <Leer>Noch keine Objekte hinterlegt.</Leer>}</>
}

function Einstellungen({ kunde, session, isAdmin, neuLaden }) {
  const [f, setF] = useState({ ansprechpartner: kunde.ansprechpartner || '', funktion: kunde.funktion || '', benachrichtigung: kunde.benachrichtigung })
  const [pw, setPw] = useState(['', ''])
  const [m, setM] = useState({}); const [p, setP] = useState({})
  async function speichern(e) {
    e.preventDefault(); setM({})
    const { error } = isAdmin
      ? await supabase.from('hausverwaltungen').update(f).eq('id', kunde.id)
      : await supabase.rpc('meine_einstellungen', { p_ansprechpartner: f.ansprechpartner, p_funktion: f.funktion, p_benachrichtigung: f.benachrichtigung })
    setM(error ? { text: 'Speichern hat nicht geklappt. Bitte erneut versuchen.', fehler: true } : { text: 'Gespeichert.' })
    if (!error) neuLaden()
  }
  async function passwort(e) {
    e.preventDefault(); setP({})
    if (pw[0].length < 10) return setP({ text: 'Das Passwort braucht mindestens 10 Zeichen.', fehler: true })
    if (pw[0] !== pw[1]) return setP({ text: 'Die Passwörter stimmen nicht überein.', fehler: true })
    const { error } = await supabase.auth.updateUser({ password: pw[0] })
    setP(error ? { text: 'Das Passwort konnte nicht geändert werden. Bitte melden Sie sich neu an und versuchen Sie es erneut.', fehler: true } : { text: 'Ihr neues Passwort ist aktiv.' })
    if (!error) setPw(['', ''])
  }
  return (
    <>
      <Kopf titel="Einstellungen" />
      <div className="zwei">
        <form className="panel" onSubmit={speichern}>
          <h2>Ansprechpartner</h2>
          <label className="flabel" htmlFor="ap">Name</label>
          <input id="ap" className="field" maxLength={80} value={f.ansprechpartner} onChange={e => setF({ ...f, ansprechpartner: e.target.value })} />
          <label className="flabel" htmlFor="fu">Funktion</label>
          <input id="fu" className="field" maxLength={80} placeholder="z. B. Office Management" value={f.funktion} onChange={e => setF({ ...f, funktion: e.target.value })} />
          <label className="haken"><input type="checkbox" checked={f.benachrichtigung} onChange={e => setF({ ...f, benachrichtigung: e.target.checked })} />
            E-Mail bei neuen Protokollen und Hinweisen{kunde.email ? ` an ${kunde.email}` : ''}</label>
          <button className="btn-c">Speichern</button><Meldung {...m} />
        </form>
        <form className="panel" onSubmit={passwort}>
          <h2>{isAdmin ? 'Mein Passwort ändern' : 'Passwort ändern'}</h2>
          <input type="hidden" autoComplete="username" value={session.user.email} readOnly />
          <label className="flabel" htmlFor="p1">Neues Passwort</label>
          <input id="p1" type="password" autoComplete="new-password" className="field" placeholder="Mindestens 10 Zeichen" value={pw[0]} onChange={e => setPw([e.target.value, pw[1]])} required />
          <label className="flabel" htmlFor="p2">Passwort wiederholen</label>
          <input id="p2" type="password" autoComplete="new-password" className="field" value={pw[1]} onChange={e => setPw([pw[0], e.target.value])} required />
          <button className="btn-c">Passwort ändern</button><Meldung {...p} />
        </form>
      </div>
      <p className="fuss">Fragen zum Portal? <a href="mailto:kontakt@nautilus-facility.de">kontakt@nautilus-facility.de</a> oder <a href="tel:+4917622844636">0176 2284 4636</a></p>
    </>
  )
}

const ANSICHTEN = { uebersicht: Uebersicht, protokolle: Protokolle, hinweise: Hinweise, berichte: Berichte, objekte: Objekte, einstellungen: Einstellungen }
