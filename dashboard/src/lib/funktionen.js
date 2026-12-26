import { supabase } from './supabase'

// Aufruf einer Server-Funktion (Supabase Edge Function), Fehlertext verstaendlich zurueckgeben
export async function funktion(name, body) {
  const { data, error } = await supabase.functions.invoke(name, { body })
  if (error) {
    let text = 'Der Server ist gerade nicht erreichbar.'
    try { text = (await error.context.json()).fehler || text } catch { /* Standardtext */ }
    throw new Error(text)
  }
  return data
}

export function pruefe({ data, error }) {
  if (error) throw new Error(error.message)
  return data
}

// PDF-Erzeugung erst bei Bedarf laden. Nach einem Deploy kennt eine alte, noch offene Seite die Datei nicht mehr.
export const pdfModul = () => import('./generatePDF').catch(() => { throw new Error('Das Portal wurde gerade aktualisiert. Bitte laden Sie die Seite neu und versuchen Sie es noch einmal.') })
