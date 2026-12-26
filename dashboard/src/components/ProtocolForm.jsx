import { useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import SignaturePad from './SignaturePad'
import { bereicheVon } from '../lib/konstanten'
import { bildKlein, hochladen, dateienLoeschen } from '../lib/dateien'
import { funktion, pruefe, pdfModul } from '../lib/funktionen'
import { heuteISO } from '../lib/zeit'
import { Meldung } from './Rahmen'

// Auswahl aller Objekte, nach Kunden gruppiert
export function ObjektWahl({ kunden, objekte, wert, onWahl, id = 'objekt' }) {
  return (
    <select id={id} className="field" value={wert} onChange={e => onWahl(e.target.value)} required>
      <option value="">Objekt wählen …</option>
      {kunden.map(k => {
        const o = objekte.filter(x => x.hausverwaltung_id === k.id)
        return o.length ? <optgroup key={k.id} label={k.name}>{o.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</optgroup> : null
      })}
    </select>
  )
}

// Ueberschrift des Hinweises: ganzer Text, wenn er kurz ist, sonst am Wortende gekuerzt mit vollem Text als Beschreibung
export function kurzUndLang(text) {
  const zeile = text.split('\n')[0]
  const titel = zeile.length <= 90 ? zeile : zeile.slice(0, 80).replace(/\s+\S*$/, '').replace(/[,;:.]$/, '') + ' …'
  return { titel, beschreibung: titel === text ? null : text }
}

export async function benachrichtigen(art, id) {
  try { return (await funktion('benachrichtigung', { art, id })).gesendet ? ' Der Kunde wurde per E-Mail informiert.' : '' }
  catch (e) { return ` E-Mail an den Kunden nicht gesendet: ${e.message}` }
}

export default function ProtocolForm({ kunden, objekte, onFertig }) {
  const leer = { objekt: '', datum: heuteISO(), von: '', bis: '', mitarbeiter: 'Philipp De Boer', maengel: '', notizen: '', melden: true }
  const [f, setF] = useState(leer)
  const [punkte, setPunkte] = useState({})
  const [fotos, setFotos] = useState([])
  const [laeuft, setLaeuft] = useState(false)
  const [m, setM] = useState({})
  const [runde, setRunde] = useState(0)
  const sig = useRef(null)
  useEffect(() => { pdfModul().catch(() => {}) }, [])   // schon beim Oeffnen laden, damit beim Speichern nichts mehr fehlt
  const objekt = objekte.find(o => o.id === f.objekt)
  const liste = useMemo(() => bereicheVon(objekt), [objekt])
  const set = k => e => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value })
  const alle = liste.every(b => punkte[b]?.erledigt)

  async function speichern(e) {
    e.preventDefault(); setM({})
    const bereiche = liste.map(name => ({ name, erledigt: !!punkte[name]?.erledigt, notiz: punkte[name]?.notiz?.trim() || '' }))
    if (!bereiche.some(b => b.erledigt)) return setM({ text: 'Bitte mindestens einen Bereich als erledigt markieren.', fehler: true })
    if (f.von && f.bis && f.bis <= f.von) return setM({ text: 'Die Endzeit liegt vor der Startzeit.', fehler: true })
    setLaeuft(true)
    const pfade = []
    try {
      const klein = []
      for (const d of fotos) klein.push(await bildKlein(d))
      const { generateProtocolPDF } = await pdfModul()
      const nummer = pruefe(await supabase.rpc('next_beleg', { p_prefix: 'NFD' }))
      const urls = klein.map(b => URL.createObjectURL(b))
      const pdf = await generateProtocolPDF({
        objekt, datum: f.datum, zeitVon: f.von, zeitBis: f.bis, mitarbeiter: f.mitarbeiter, bereiche,
        notizen: f.notizen, maengel: f.maengel, nummer, signatureDataURL: sig.current?.getDataURL(), fotoUrls: urls,
      })
      urls.forEach(u => URL.revokeObjectURL(u))
      for (const b of klein) pfade.push(await hochladen(`protokolle/${objekt.id}/${crypto.randomUUID()}.jpg`, b))
      const pdfPfad = `protokolle/${objekt.id}/${nummer}.pdf`
      await hochladen(pdfPfad, pdf); pfade.push(pdfPfad)
      const p = pruefe(await supabase.from('protokolle').insert({
        objekt_id: objekt.id, nummer, datum: f.datum, zeit_von: f.von || null, zeit_bis: f.bis || null, mitarbeiter: f.mitarbeiter,
        notizen: f.notizen.trim() || null, maengel: f.maengel.trim() || null, bereiche, foto_pfade: pfade.slice(0, -1), pdf_pfad: pdfPfad,
      }).select('id').single())
      pfade.length = 0
      await supabase.from('termine').update({ status: 'erledigt', protokoll_id: p.id }).eq('objekt_id', objekt.id).eq('datum', f.datum).eq('status', 'geplant')
      let zusatz = ''
      if (f.maengel.trim() && f.melden) {
        const nr = pruefe(await supabase.rpc('next_beleg', { p_prefix: 'NFS' }))
        const { error } = await supabase.from('schadensmeldungen').insert({ objekt_id: objekt.id, nummer: nr, ...kurzUndLang(f.maengel.trim()), behoben: false })
        zusatz = error ? ' Der Hinweis konnte nicht angelegt werden, bitte von Hand melden.' : ` Hinweis ${nr} angelegt.`
      }
      const mail = await benachrichtigen('protokoll', p.id)
      setF({ ...leer, mitarbeiter: f.mitarbeiter }); setPunkte({}); setFotos([]); setRunde(r => r + 1)
      setM({ text: `Protokoll ${nummer} für ${objekt.name} gespeichert.${zusatz}${mail}` })
      onFertig?.()
    } catch (err) {
      await dateienLoeschen(pfade)
      setM({ text: 'Nicht gespeichert: ' + err.message, fehler: true })
    }
    setLaeuft(false)
  }

  return (
    <form onSubmit={speichern} className="panel formular" key={runde}>
      <h2>Reinigungsprotokoll</h2>
      <label className="flabel" htmlFor="objekt">Objekt</label>
      <ObjektWahl kunden={kunden} objekte={objekte} wert={f.objekt} onWahl={v => { setF({ ...f, objekt: v }); setPunkte({}) }} />
      <div className="drei">
        <div><label className="flabel" htmlFor="pd">Datum</label><input id="pd" type="date" className="field" value={f.datum} max={heuteISO()} onChange={set('datum')} required /></div>
        <div><label className="flabel" htmlFor="pv">Von (optional)</label><input id="pv" type="time" className="field" value={f.von} onChange={set('von')} /></div>
        <div><label className="flabel" htmlFor="pb">Bis (optional)</label><input id="pb" type="time" className="field" value={f.bis} onChange={set('bis')} /></div>
      </div>
      <label className="flabel" htmlFor="pm">Mitarbeiter</label>
      <input id="pm" className="field" value={f.mitarbeiter} onChange={set('mitarbeiter')} required />

      {objekt && <fieldset className="punkte">
        <legend className="flabel">Bereiche</legend>
        <button type="button" className="btn-klein" onClick={() => setPunkte(alle ? {} : Object.fromEntries(liste.map(b => [b, { ...punkte[b], erledigt: true }])))}>{alle ? 'Alle abwählen' : 'Alle erledigt'}</button>
        {liste.map(b => (
          <div key={b} className={`punkt${punkte[b]?.erledigt ? ' an' : ''}`}>
            <label className="haken"><input type="checkbox" checked={!!punkte[b]?.erledigt} onChange={e => setPunkte({ ...punkte, [b]: { ...punkte[b], erledigt: e.target.checked } })} />{b}</label>
            <input className="field" placeholder="Notiz (optional)" aria-label={`Notiz zu ${b}`} maxLength={80} value={punkte[b]?.notiz || ''} onChange={e => setPunkte({ ...punkte, [b]: { ...punkte[b], notiz: e.target.value } })} />
          </div>
        ))}
      </fieldset>}

      <label className="flabel" htmlFor="pa">Auffälligkeiten oder Schäden (optional)</label>
      <textarea id="pa" className="field" rows={2} placeholder="z. B. Glühbirne defekt, Flur 2. OG" value={f.maengel} onChange={set('maengel')} />
      {f.maengel.trim() && <label className="haken"><input type="checkbox" checked={f.melden} onChange={set('melden')} />Auch als Hinweis im Portal anlegen</label>}
      <label className="flabel" htmlFor="pn">Notiz für den Kunden (optional)</label>
      <textarea id="pn" className="field" rows={2} value={f.notizen} onChange={set('notizen')} />
      <FotoWahl fotos={fotos} setFotos={setFotos} />
      <SignaturePad ref={sig} label="Unterschrift (optional)" />
      <button className="btn-c breit" disabled={laeuft}>{laeuft ? 'Wird gespeichert …' : 'Protokoll speichern'}</button>
      <Meldung {...m} />
    </form>
  )
}

export function FotoWahl({ fotos, setFotos, max = 12 }) {
  return (
    <div>
      <label className="flabel" htmlFor="fo">Fotos (optional, höchstens {max})</label>
      <input id="fo" type="file" accept="image/*" multiple className="field" onChange={e => { setFotos([...fotos, ...e.target.files].slice(0, max)); e.target.value = '' }} />
      {fotos.length > 0 && <p className="klein">{fotos.length === 1 ? '1 Foto' : `${fotos.length} Fotos`} gewählt <button type="button" className="link" onClick={() => setFotos([])}>Auswahl löschen</button></p>}
    </div>
  )
}
