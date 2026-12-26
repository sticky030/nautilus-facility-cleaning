import { useCallback, useEffect, useState } from 'react'
import { useParams, useNavigate, useSearchParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import Rahmen, { Kopf, Laden, Leer, Meldung } from '../components/Rahmen'
import { EinsatzTabelle, PdfKnopf, Fotos } from '../components/Listen'
import { einsaetze, ladeKunde, naechsterTermin, offeneHinweise } from '../lib/kundendaten'
import { leistungVon } from '../lib/konstanten'
import { signiert, blobSpeichern, dateienLoeschen } from '../lib/dateien'
import { pdfModul } from '../lib/funktionen'
import { tag, tagLang, wann, heuteISO } from '../lib/zeit'
import { ArrowLeft, Download, CheckCheck, Trash2 } from 'lucide-react'

export default function PropertyDetail({ session, isAdmin }) {
  const { id } = useParams()
  const navigate = useNavigate()
  const [suche, setSuche] = useSearchParams()
  const tab = suche.get('bereich') || 'protokolle'
  const [d, setD] = useState(null)
  const [urls, setUrls] = useState({})
  const [fehler, setFehler] = useState('')

  const laden = useCallback(async () => {
    try {
      let daten = await ladeKunde({ session, isAdmin })
      let o = daten.objekte.find(x => x.id === id)
      if (!o && isAdmin) {   // Objekt eines anderen Kunden: Ansicht umschalten
        const { data } = await supabase.from('objekte').select('hausverwaltung_id').eq('id', id).maybeSingle()
        if (data) { sessionStorage.setItem('nfc-kunde', data.hausverwaltung_id); daten = await ladeKunde({ session, isAdmin }); o = daten.objekte.find(x => x.id === id) }
      }
      setD({ ...daten, o: o || null })
      if (o) setUrls(await signiert([...o.protokolle.flatMap(p => p.foto_pfade || []), ...o.schadensmeldungen.flatMap(s => s.foto_pfade || [])]))
    } catch { setFehler('Die Daten sind gerade nicht erreichbar. Bitte laden Sie die Seite neu.') }
  }, [id, session.user.id, isAdmin])
  useEffect(() => { laden() }, [laden])

  const o = d?.o
  const protokolle = (o?.protokolle || []).slice().sort((a, b) => (b.datum + (b.zeit_bis || '')).localeCompare(a.datum + (a.zeit_bis || '')))
  const hinweise = (o?.schadensmeldungen || []).slice().sort((a, b) => (a.behoben - b.behoben) || b.created_at.localeCompare(a.created_at))
  const termine = o ? einsaetze([o]).filter(e => e.status !== 'erledigt' && e.datum >= heuteISO()).sort((a, b) => a.datum.localeCompare(b.datum)) : []
  const n = o && naechsterTermin(o)

  async function behoben(s) {
    const { error } = await supabase.from('schadensmeldungen').update({ behoben: !s.behoben, behoben_am: s.behoben ? null : new Date().toISOString() }).eq('id', s.id)
    if (error) alert(error.message); else laden()
  }
  async function loeschen(tabelle, zeile, name) {
    if (!window.confirm(`${name} endgültig löschen? Das lässt sich nicht rückgängig machen.`)) return
    const { error } = await supabase.from(tabelle).delete().eq('id', zeile.id)
    if (error) return alert(error.message)
    await dateienLoeschen([...(zeile.foto_pfade || []), zeile.pdf_pfad]); laden()
  }
  async function hinweisPdf(s) {
    try {
      const { generateSchadenPDF } = await pdfModul()
      blobSpeichern(await generateSchadenPDF({
        objekt: o, kunde: d.kunde?.name, titel: s.titel, nummer: s.nummer, beschreibung: s.beschreibung,
        datum: s.created_at.slice(0, 10), behoben: s.behoben, dringend: s.dringend, fotoUrls: (s.foto_pfade || []).map(p => urls[p]).filter(Boolean),
      }), `${s.nummer || 'Hinweis'}.pdf`)
    } catch (e) { alert('PDF konnte nicht erstellt werden: ' + e.message) }
  }

  const Reiter = ({ k, children }) => <button className={`reiter${tab === k ? ' an' : ''}`} aria-pressed={tab === k} onClick={() => setSuche({ bereich: k }, { replace: true })}>{children}</button>

  return (
    <Rahmen kunde={d?.kunde} isAdmin={isAdmin} ansicht="objekte" offen={offeneHinweise(d?.objekte || []).length}>
      <button onClick={() => navigate('/dashboard/uebersicht')} className="zurueck"><ArrowLeft />Zur Übersicht</button>
      <Meldung text={fehler} fehler />
      {!d ? (fehler ? null : <Laden />) : !o ? <Leer>Dieses Objekt gibt es nicht oder es gehört nicht zu Ihrem Konto.</Leer> : <>
        <Kopf titel={o.name} unter={o.adresse} rechts={<span className={`lage${o.status !== 'ok' ? ' warn' : ''}`}>● {o.status === 'ok' ? 'Alles in Ordnung' : 'Hinweis offen'}</span>} />
        <dl className="fakten">
          <div><dt>Leistung</dt><dd>{leistungVon(o)}</dd></div>
          {o.turnus && <div><dt>Turnus</dt><dd>{o.turnus}</dd></div>}
          <div><dt>Nächster Einsatz</dt><dd>{n ? wann(n.datum, n.zeit) : 'noch nicht geplant'}</dd></div>
        </dl>
        <div className="reiterleiste"><Reiter k="protokolle">Protokolle ({protokolle.length})</Reiter><Reiter k="hinweise">Hinweise ({hinweise.length})</Reiter><Reiter k="termine">Termine ({termine.length})</Reiter></div>

        {tab === 'protokolle' && (protokolle.length ? protokolle.map(p => (
          <article key={p.id} className="panel eintrag">
            <header><div><h2>{tagLang(p.datum)}</h2><p>{[p.nummer, p.zeit_von && p.zeit_bis && `${p.zeit_von.slice(0, 5)} bis ${p.zeit_bis.slice(0, 5)} Uhr`, p.mitarbeiter].filter(Boolean).join(' · ')}</p></div>
              <div className="aktionen">{p.pdf_pfad && <PdfKnopf pfad={p.pdf_pfad} name={`${p.nummer || 'Protokoll'}.pdf`} />}
                {isAdmin && <button className="btn-klein rot" onClick={() => loeschen('protokolle', p, 'Protokoll')} aria-label="Protokoll löschen"><Trash2 /></button>}</div></header>
            {p.bereiche?.length > 0 && <ul className="bereiche">{p.bereiche.map(b => <li key={b.name} className={b.erledigt ? '' : 'offen'}>{b.erledigt ? '✓' : '○'} {b.name}{b.notiz && <em>{b.notiz}</em>}</li>)}</ul>}
            {p.maengel && <p className="gelb-text">Auffälligkeit: {p.maengel}</p>}
            {p.notizen && <p>{p.notizen}</p>}
            <Fotos urls={(p.foto_pfade || []).map(x => urls[x]).filter(Boolean)} />
          </article>
        )) : <Leer>Noch keine Protokolle vorhanden.</Leer>)}

        {tab === 'hinweise' && (hinweise.length ? hinweise.map(s => (
          <article key={s.id} className="panel eintrag">
            <header><div><h2>{s.titel}</h2><p>{[s.nummer, `Gemeldet ${tag(s.created_at)}`, s.behoben_am && `behoben ${tag(s.behoben_am)}`].filter(Boolean).join(' · ')}</p></div>
              <div className="aktionen"><span className={`pille${s.behoben ? '' : s.dringend ? ' rot' : ' warn'}`}>{s.behoben ? '✓ Behoben' : s.dringend ? 'Dringend' : 'Offen'}</span>
                <button className="btn-klein" onClick={() => hinweisPdf(s)}><Download />PDF</button>
                {isAdmin && <button className="btn-klein" onClick={() => behoben(s)}><CheckCheck />{s.behoben ? 'Wieder öffnen' : 'Behoben'}</button>}
                {isAdmin && <button className="btn-klein rot" onClick={() => loeschen('schadensmeldungen', s, 'Hinweis')} aria-label="Hinweis löschen"><Trash2 /></button>}</div></header>
            {s.beschreibung && <p>{s.beschreibung}</p>}
            <Fotos urls={(s.foto_pfade || []).map(x => urls[x]).filter(Boolean)} />
          </article>
        )) : <Leer>Keine Hinweise zu diesem Objekt.</Leer>)}

        {tab === 'termine' && <EinsatzTabelle zeilen={termine} leer="Zurzeit sind keine Termine eingetragen." />}
      </>}
    </Rahmen>
  )
}
