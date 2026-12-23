import { supabase } from './supabase'
import { pruefe } from './funktionen'
import { leistungVon } from './konstanten'
import { heuteISO } from './zeit'

const OBJEKT = `id, hausverwaltung_id, name, adresse, status, art, gebiet, leistung, groesse, turnus, bereiche,
  protokolle ( id, nummer, datum, zeit_von, zeit_bis, mitarbeiter, notizen, maengel, bereiche, foto_pfade, pdf_pfad ),
  schadensmeldungen ( id, nummer, titel, beschreibung, dringend, behoben, behoben_am, created_at, foto_pfade ),
  termine ( id, datum, zeit, leistung, status, hinweis )`

export const vorherigerKunde = () => { try { return sessionStorage.getItem('nfc-kunde') } catch { return null } }
export const kundeMerken = id => { try { sessionStorage.setItem('nfc-kunde', id) } catch { /* egal */ } }

// Kunde sieht sich selbst, Administrator kann die Ansicht jedes Kunden oeffnen
export async function ladeKunde({ session, isAdmin }) {
  const felder = 'id, name, email, ansprechpartner, funktion, benachrichtigung'
  let kunden = []
  if (isAdmin) kunden = pruefe(await supabase.from('hausverwaltungen').select(felder).order('name'))
  else kunden = pruefe(await supabase.from('hausverwaltungen').select(felder).eq('user_id', session.user.id).order('name'))
  const kunde = (isAdmin && kunden.find(k => k.id === vorherigerKunde())) || kunden[0] || null
  if (!kunde) return { kunden, kunde: null, objekte: [] }
  let frage = supabase.from('objekte').select(OBJEKT).order('name')
  frage = isAdmin ? frage.eq('hausverwaltung_id', kunde.id) : frage.in('hausverwaltung_id', kunden.map(k => k.id))
  return { kunden, kunde, objekte: pruefe(await frage) }
}

const neu = (a, b) => (b.datum + (b.zeit || '')).localeCompare(a.datum + (a.zeit || ''))

// Alle Einsaetze: erledigte aus Protokollen, kommende und entfallene aus dem Terminplan
export function einsaetze(objekte) {
  const heute = heuteISO()
  const aus = []
  for (const o of objekte) {
    const mitProtokoll = new Set((o.protokolle || []).map(p => p.datum))
    for (const p of o.protokolle || []) aus.push({ key: 'p' + p.id, objekt: o, datum: p.datum, zeit: p.zeit_bis || p.zeit_von, leistung: leistungVon(o), status: 'erledigt', protokoll: p })
    for (const t of o.termine || []) {
      if (t.status === 'erledigt' || (t.status === 'geplant' && (t.datum < heute || mitProtokoll.has(t.datum)))) continue
      aus.push({ key: 't' + t.id, objekt: o, datum: t.datum, zeit: t.zeit, leistung: t.leistung || leistungVon(o), status: t.status, hinweis: t.hinweis })
    }
  }
  return aus
}

export function uebersichtsZeilen(objekte, erledigt = 6, geplant = 4) {
  const alle = einsaetze(objekte)
  return [
    ...alle.filter(e => e.status === 'erledigt').sort(neu).slice(0, erledigt),
    ...alle.filter(e => e.status !== 'erledigt' && e.datum >= heuteISO()).sort((a, b) => neu(b, a)).slice(0, geplant),
  ]
}

export const letztesProtokoll = o => (o.protokolle || []).slice()
  .sort((a, b) => neu({ datum: a.datum, zeit: a.zeit_bis }, { datum: b.datum, zeit: b.zeit_bis }))[0] || null
export const naechsterTermin = o => (o.termine || []).filter(t => t.status === 'geplant' && t.datum >= heuteISO())
  .sort((a, b) => (a.datum + (a.zeit || '')).localeCompare(b.datum + (b.zeit || '')))[0] || null
export const offeneHinweise = objekte => objekte.flatMap(o => (o.schadensmeldungen || []).filter(s => !s.behoben).map(s => ({ ...s, objekt: o })))
  .sort((a, b) => (b.dringend - a.dringend) || b.created_at.localeCompare(a.created_at))
