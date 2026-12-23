import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { addDays, addMonths, format, parseISO } from 'date-fns'
import { supabase } from '../lib/supabase'
import Rahmen, { Kopf, Laden, Leer, Meldung } from '../components/Rahmen'
import ProtocolForm, { ObjektWahl, FotoWahl, benachrichtigen } from '../components/ProtocolForm'
import { ARTEN, bereicheVon } from '../lib/konstanten'
import { fotosHochladen, dateienLoeschen } from '../lib/dateien'
import { funktion, pruefe } from '../lib/funktionen'
import { kundeMerken } from '../lib/kundendaten'
import { heuteISO, wann } from '../lib/zeit'
import { Copy, Eye, KeyRound, Pencil, Plus, Trash2 } from 'lucide-react'

const TEILE = [['protokoll', 'Protokoll'], ['hinweis', 'Hinweis'], ['termine', 'Termine'], ['kunden', 'Kunden']]

export default function Admin() {
  const [teil, setTeil] = useState('protokoll')
  const [d, setD] = useState(null)
  const [fehler, setFehler] = useState('')
  const laden = useCallback(async () => {
    try {
      const [k, o, t] = await Promise.all([
        supabase.from('hausverwaltungen').select('id, name, email, ansprechpartner, funktion, benachrichtigung, user_id').order('name'),
        supabase.from('objekte').select('id, hausverwaltung_id, name, adresse, art, gebiet, leistung, groesse, turnus, bereiche').order('name'),
        supabase.from('termine').select('id, objekt_id, datum, zeit, leistung, status, hinweis').gte('datum', heuteISO()).order('datum').order('zeit'),
      ])
      setD({ kunden: pruefe(k), objekte: pruefe(o), termine: pruefe(t) }); setFehler('')
    } catch (e) { setFehler('Daten nicht erreichbar: ' + e.message) }
  }, [])
  useEffect(() => { laden() }, [laden])
  const Teil = { protokoll: ProtokollTeil, hinweis: HinweisTeil, termine: TermineTeil, kunden: KundenTeil }[teil]
  return (
    <Rahmen isAdmin ansicht="admin">
      <Kopf titel="Verwaltung" />
      <div className="reiterleiste">{TEILE.map(([k, l]) => <button key={k} className={`reiter${teil === k ? ' an' : ''}`} aria-pressed={teil === k} onClick={() => setTeil(k)}>{l}</button>)}</div>
      <Meldung text={fehler} fehler />
      {!d ? (fehler ? null : <Laden />) : (teil !== 'kunden' && !d.objekte.length)
        ? <Leer>Bitte zuerst unter „Kunden“ einen Kunden mit Objekt anlegen.</Leer>
        : <Teil {...d} neu={laden} />}
    </Rahmen>
  )
}

const ProtokollTeil = ({ kunden, objekte, neu }) => <ProtocolForm kunden={kunden} objekte={objekte} onFertig={neu} />

function HinweisTeil({ kunden, objekte, neu }) {
  const leer = { objekt: '', titel: '', beschreibung: '', dringend: false }
  const [f, setF] = useState(leer); const [fotos, setFotos] = useState([])
  const [m, setM] = useState({}); const [laeuft, setLaeuft] = useState(false)
  async function speichern(e) {
    e.preventDefault(); setM({}); setLaeuft(true)
    let pfade = []
    try {
      pfade = await fotosHochladen('schaeden', f.objekt, fotos)
      const nummer = pruefe(await supabase.rpc('next_beleg', { p_prefix: 'NFS' }))
      const h = pruefe(await supabase.from('schadensmeldungen').insert({ objekt_id: f.objekt, nummer, titel: f.titel.trim(), beschreibung: f.beschreibung.trim() || null, dringend: f.dringend, behoben: false, foto_pfade: pfade }).select('id').single())
      pfade = []
      const mail = await benachrichtigen('hinweis', h.id)
      setF(leer); setFotos([]); setM({ text: `Hinweis ${nummer} gespeichert.${mail}` }); neu()
    } catch (err) { await dateienLoeschen(pfade); setM({ text: 'Nicht gespeichert: ' + err.message, fehler: true }) }
    setLaeuft(false)
  }
  return (
    <form className="panel formular" onSubmit={speichern}>
      <h2>Hinweis oder Schaden melden</h2>
      <label className="flabel" htmlFor="objekt">Objekt</label>
      <ObjektWahl kunden={kunden} objekte={objekte} wert={f.objekt} onWahl={v => setF({ ...f, objekt: v })} />
      <label className="flabel" htmlFor="ht">Kurz gesagt</label>
      <input id="ht" className="field" maxLength={90} placeholder="z. B. Glühbirne defekt, Flur 2. OG" value={f.titel} onChange={e => setF({ ...f, titel: e.target.value })} required />
      <label className="flabel" htmlFor="hb">Beschreibung (optional)</label>
      <textarea id="hb" className="field" rows={3} value={f.beschreibung} onChange={e => setF({ ...f, beschreibung: e.target.value })} />
      <FotoWahl fotos={fotos} setFotos={setFotos} />
      <label className="haken"><input type="checkbox" checked={f.dringend} onChange={e => setF({ ...f, dringend: e.target.checked })} />Dringend</label>
      <button className="btn-c breit" disabled={laeuft}>{laeuft ? 'Wird gespeichert …' : 'Hinweis speichern'}</button>
      <Meldung {...m} />
    </form>
  )
}

function TermineTeil({ kunden, objekte, termine, neu }) {
  const [f, setF] = useState({ objekt: '', datum: heuteISO(), zeit: '', takt: '7', anzahl: 12, leistung: '' })
  const [m, setM] = useState({})
  async function anlegen(e) {
    e.preventDefault(); setM({})
    const start = parseISO(f.datum); const n = f.takt === '0' ? 1 : Math.min(60, Math.max(1, +f.anzahl || 1))
    const reihe = Array.from({ length: n }, (_, i) => ({
      objekt_id: f.objekt, zeit: f.zeit || null, leistung: f.leistung.trim() || null,
      datum: format(f.takt === 'm' ? addMonths(start, i) : addDays(start, i * +f.takt), 'yyyy-MM-dd'),
    }))
    const { error } = await supabase.from('termine').insert(reihe)
    if (error) return setM({ text: error.code === '23505' ? 'An einem dieser Tage steht zur selben Uhrzeit schon ein Termin für dieses Objekt.' : error.message, fehler: true })
    setM({ text: n === 1 ? 'Termin eingetragen.' : `${n} Termine eingetragen, letzter am ${wann(reihe[n - 1].datum)}.` }); neu()
  }
  async function aendern(t, werte) { const { error } = await supabase.from('termine').update(werte).eq('id', t.id); if (error) alert(error.message); neu() }
  async function weg(t) { const { error } = await supabase.from('termine').delete().eq('id', t.id); if (error) alert(error.message); neu() }
  function entfaellt(t) {
    if (t.status === 'entfallen') return aendern(t, { status: 'geplant', hinweis: null })
    const grund = window.prompt('Kurzer Grund für den Kunden (optional), z. B. „Feiertag, Ersatz am 07.01.“', '')
    if (grund !== null) aendern(t, { status: 'entfallen', hinweis: grund.trim() || null })
  }
  return (
    <>
      <form className="panel formular" onSubmit={anlegen}>
        <h2>Termine planen</h2>
        <label className="flabel" htmlFor="objekt">Objekt</label>
        <ObjektWahl kunden={kunden} objekte={objekte} wert={f.objekt} onWahl={v => setF({ ...f, objekt: v })} />
        <div className="drei">
          <div><label className="flabel" htmlFor="td">Erster Termin</label><input id="td" type="date" className="field" min={heuteISO()} value={f.datum} onChange={e => setF({ ...f, datum: e.target.value })} required /></div>
          <div><label className="flabel" htmlFor="tz">Uhrzeit (optional)</label><input id="tz" type="time" className="field" value={f.zeit} onChange={e => setF({ ...f, zeit: e.target.value })} /></div>
          <div><label className="flabel" htmlFor="tt">Wiederholung</label><select id="tt" className="field" value={f.takt} onChange={e => setF({ ...f, takt: e.target.value })}>
            <option value="0">einmalig</option><option value="7">jede Woche</option><option value="14">alle 14 Tage</option><option value="m">jeden Monat</option></select></div>
        </div>
        {f.takt !== '0' && <><label className="flabel" htmlFor="ta">Wie viele Termine</label><input id="ta" type="number" min="1" max="60" className="field" value={f.anzahl} onChange={e => setF({ ...f, anzahl: e.target.value })} /></>}
        <label className="flabel" htmlFor="tl">Leistung (nur wenn abweichend)</label>
        <input id="tl" className="field" placeholder="z. B. Fensterreinigung" value={f.leistung} onChange={e => setF({ ...f, leistung: e.target.value })} />
        <button className="btn-c breit">Eintragen</button><Meldung {...m} />
      </form>
      <h2 className="zwischen">Kommende Termine ({termine.length})</h2>
      {!termine.length ? <Leer>Keine Termine geplant.</Leer> : <div className="panel liste">{termine.map(t => {
        const o = objekte.find(x => x.id === t.objekt_id)
        return <div key={t.id} className="lzeile"><div><b>{wann(t.datum, t.zeit)}</b> {o?.name}{t.leistung ? `, ${t.leistung}` : ''}{t.status === 'entfallen' && <em className="gelb-text"> entfällt{t.hinweis ? `: ${t.hinweis}` : ''}</em>}{t.status === 'erledigt' && <em> erledigt</em>}</div>
          <div className="aktionen">{t.status !== 'erledigt' && <button className="btn-klein" onClick={() => entfaellt(t)}>{t.status === 'entfallen' ? 'Findet statt' : 'Entfällt'}</button>}
            <button className="btn-klein rot" onClick={() => weg(t)} aria-label="Termin löschen"><Trash2 /></button></div></div>
      })}</div>}
    </>
  )
}

function KundenTeil({ kunden, objekte, neu }) {
  const navigate = useNavigate()
  const [kunde, setKunde] = useState(null)      // {} = neuer Kunde
  const [objekt, setObjekt] = useState(null)
  const [link, setLink] = useState(null)
  const [m, setM] = useState({})
  async function zugang(k) {
    setM({}); setLink(null)
    try {
      const r = await funktion('kunde-zugang', { kunde_id: k.id })
      setLink({ kunde: k, url: `${window.location.origin}/zugang#einladung=${r.schluessel}&art=${r.art}` }); neu()
    } catch (e) { setM({ text: e.message, fehler: true }) }
  }
  async function loeschen(tabelle, z, was) {
    const teil = tabelle === 'objekte' ? [z.id] : objekte.filter(o => o.hausverwaltung_id === z.id).map(o => o.id)
    if (!window.confirm(`${was} „${z.name}“ mit allen Protokollen, Hinweisen, Terminen und Fotos endgültig löschen? Das lässt sich nicht rückgängig machen.`)) return
    const [p, s] = teil.length ? await Promise.all([supabase.from('protokolle').select('foto_pfade, pdf_pfad').in('objekt_id', teil), supabase.from('schadensmeldungen').select('foto_pfade').in('objekt_id', teil)]) : [{}, {}]
    try { if (z.user_id) await funktion('kunde-zugang', { kunde_id: z.id, entfernen: true }) } catch (e) { return setM({ text: 'Nicht gelöscht: ' + e.message, fehler: true }) }
    const { error } = await supabase.from(tabelle).delete().eq('id', z.id)
    if (error) return setM({ text: error.message, fehler: true })
    await dateienLoeschen([...(p.data || []).flatMap(x => [...(x.foto_pfade || []), x.pdf_pfad]), ...(s.data || []).flatMap(x => x.foto_pfade || [])]); neu()
  }
  if (kunde) return <KundeForm start={kunde} fertig={() => { setKunde(null); neu() }} zurueck={() => setKunde(null)} />
  if (objekt) return <ObjektForm start={objekt} kunden={kunden} fertig={() => { setObjekt(null); neu() }} zurueck={() => setObjekt(null)} />
  return (
    <>
      <div className="aktionen links"><button className="btn-c" onClick={() => setKunde({})}><Plus />Neuer Kunde</button>
        {kunden.length > 0 && <button className="btn-line" onClick={() => setObjekt({ hausverwaltung_id: kunden[0].id, art: 'buero' })}><Plus />Neues Objekt</button>}</div>
      <Meldung {...m} />
      {link && <div className="panel linkbox"><h2>Zugangslink für {link.kunde.name}</h2>
        <p>Diesen Link schickst du dem Kunden per E-Mail oder WhatsApp. Er vergibt damit sein Passwort. Der Link gilt 24 Stunden und nur einmal.</p>
        <code>{link.url}</code><div className="aktionen links"><button className="btn-c" onClick={async e => { const b = e.currentTarget; await navigator.clipboard.writeText(link.url); b.lastChild.textContent = 'Kopiert' }}><Copy />Kopieren</button><button className="btn-line" onClick={() => setLink(null)}>Schließen</button></div></div>}
      {!kunden.length && <Leer>Noch kein Kunde angelegt.</Leer>}
      {kunden.map(k => (
        <article key={k.id} className="panel eintrag">
          <header><div><h2>{k.name}</h2><p>{[k.ansprechpartner, k.email || 'keine E-Mail hinterlegt', k.user_id ? 'Zugang eingerichtet' : 'noch kein Zugang'].filter(Boolean).join(' · ')}</p></div>
            <div className="aktionen">
              <button className="btn-klein" onClick={() => { kundeMerken(k.id); navigate('/dashboard/uebersicht') }}><Eye />Ansicht</button>
              {k.email && <button className="btn-klein" onClick={() => zugang(k)}><KeyRound />{k.user_id ? 'Neuer Link' : 'Zugang'}</button>}
              <button className="btn-klein" onClick={() => setKunde(k)} aria-label={`${k.name} bearbeiten`}><Pencil /></button>
              <button className="btn-klein rot" onClick={() => loeschen('hausverwaltungen', k, 'Kunde')} aria-label={`${k.name} löschen`}><Trash2 /></button>
            </div></header>
          {objekte.filter(o => o.hausverwaltung_id === k.id).map(o => (
            <div key={o.id} className="lzeile"><div><b>{o.name}</b> {[(ARTEN[o.art] || ARTEN.sonstiges).label, o.groesse, o.turnus].filter(Boolean).join(' · ')}</div>
              <div className="aktionen"><button className="btn-klein" onClick={() => setObjekt(o)} aria-label={`${o.name} bearbeiten`}><Pencil /></button>
                <button className="btn-klein rot" onClick={() => loeschen('objekte', o, 'Objekt')} aria-label={`${o.name} löschen`}><Trash2 /></button></div></div>
          ))}
        </article>
      ))}
    </>
  )
}

function Feld({ l, k, f, setF, ...rest }) {
  return <div><label className="flabel" htmlFor={`f-${k}`}>{l}</label><input id={`f-${k}`} className="field" value={f[k] || ''} onChange={e => setF({ ...f, [k]: e.target.value })} {...rest} /></div>
}

function KundeForm({ start, fertig, zurueck }) {
  const [f, setF] = useState(start); const [m, setM] = useState({})
  async function speichern(e) {
    e.preventDefault()
    const w = { name: f.name.trim(), email: f.email?.trim().toLowerCase() || null, ansprechpartner: f.ansprechpartner?.trim() || null, funktion: f.funktion?.trim() || null, benachrichtigung: !!f.benachrichtigung }
    const { error } = start.id ? await supabase.from('hausverwaltungen').update(w).eq('id', start.id) : await supabase.from('hausverwaltungen').insert(w)
    if (error) setM({ text: error.message, fehler: true }); else fertig()
  }
  return (
    <form className="panel formular" onSubmit={speichern}>
      <h2>{start.id ? 'Kunde bearbeiten' : 'Neuer Kunde'}</h2>
      <Feld l="Firma" k="name" f={f} setF={setF} required />
      <Feld l="E-Mail für den Zugang" k="email" f={f} setF={setF} type="email" />
      {start.user_id && (f.email || '') !== (start.email || '') && <p className="gelb-text">Nach dem Speichern bitte auf „Neuer Link“ klicken. Erst dann verliert die alte Adresse den Zugriff.</p>}
      <Feld l="Ansprechpartner" k="ansprechpartner" f={f} setF={setF} placeholder="Vor- und Nachname" />
      <Feld l="Funktion" k="funktion" f={f} setF={setF} placeholder="z. B. Office Management" />
      <label className="haken"><input type="checkbox" checked={!!f.benachrichtigung} onChange={e => setF({ ...f, benachrichtigung: e.target.checked })} />E-Mail bei neuen Protokollen und Hinweisen</label>
      <div className="aktionen links"><button className="btn-c">Speichern</button><button type="button" className="btn-line" onClick={zurueck}>Abbrechen</button></div><Meldung {...m} />
    </form>
  )
}

function ObjektForm({ start, kunden, fertig, zurueck }) {
  const [f, setF] = useState(start); const [m, setM] = useState({})
  const [punkte, setPunkte] = useState((start.bereiche || []).join('\n'))
  async function speichern(e) {
    e.preventDefault()
    const eigene = [...new Set(punkte.split('\n').map(x => x.trim()).filter(Boolean))]
    const w = { hausverwaltung_id: f.hausverwaltung_id, name: f.name.trim(), adresse: f.adresse?.trim() || null, art: f.art || 'buero', gebiet: f.gebiet?.trim() || null, groesse: f.groesse?.trim() || null, turnus: f.turnus?.trim() || null, leistung: f.leistung?.trim() || null, bereiche: eigene.length ? eigene : null }
    const { error } = start.id ? await supabase.from('objekte').update(w).eq('id', start.id) : await supabase.from('objekte').insert(w)
    if (error) setM({ text: error.message, fehler: true }); else fertig()
  }
  return (
    <form className="panel formular" onSubmit={speichern}>
      <h2>{start.id ? 'Objekt bearbeiten' : 'Neues Objekt'}</h2>
      <div><label className="flabel" htmlFor="f-k">Kunde</label><select id="f-k" className="field" value={f.hausverwaltung_id} onChange={e => setF({ ...f, hausverwaltung_id: e.target.value })}>{kunden.map(k => <option key={k.id} value={k.id}>{k.name}</option>)}</select></div>
      <Feld l="Name des Objekts" k="name" f={f} setF={setF} required placeholder="z. B. Agenturbüro Prenzlauer Berg" />
      <div><label className="flabel" htmlFor="f-a">Art</label><select id="f-a" className="field" value={f.art || 'buero'} onChange={e => setF({ ...f, art: e.target.value })}>{Object.entries(ARTEN).map(([k, a]) => <option key={k} value={k}>{a.label}</option>)}</select></div>
      <Feld l="Adresse" k="adresse" f={f} setF={setF} placeholder="Straße, PLZ Berlin" required />
      <div className="drei"><Feld l="Bezirk" k="gebiet" f={f} setF={setF} placeholder="z. B. Pankow" /><Feld l="Größe" k="groesse" f={f} setF={setF} placeholder="z. B. 320 m²" /><Feld l="Turnus" k="turnus" f={f} setF={setF} placeholder="z. B. Di + Fr" /></div>
      <Feld l="Leistung (nur wenn abweichend)" k="leistung" f={f} setF={setF} placeholder={(ARTEN[f.art] || ARTEN.buero).leistung} />
      <div><label className="flabel" htmlFor="f-b">Eigene Checkliste (optional, ein Punkt je Zeile)</label>
        <textarea id="f-b" className="field" rows={6} value={punkte} onChange={e => setPunkte(e.target.value)} placeholder={bereicheVon({ art: f.art }).join('\n')} /></div>
      <div className="aktionen links"><button className="btn-c">Speichern</button><button type="button" className="btn-line" onClick={zurueck}>Abbrechen</button></div><Meldung {...m} />
    </form>
  )
}
