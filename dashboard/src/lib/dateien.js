import { supabase } from './supabase'

const BUCKET = 'fotos'

// Handyfotos vor dem Hochladen verkleinern (hoechstens 1600 px, JPEG). Entfernt zugleich Standortdaten aus dem Bild.
export async function bildKlein(datei, max = 1600) {
  const bild = await createImageBitmap(datei, { imageOrientation: 'from-image' }).catch(() => null)
  if (!bild) throw new Error(`Das Foto „${datei.name}“ kann nicht gelesen werden. Bitte als JPG oder PNG wählen.`)
  const f = Math.min(1, max / Math.max(bild.width, bild.height))
  const c = document.createElement('canvas')
  c.width = Math.round(bild.width * f); c.height = Math.round(bild.height * f)
  const x = c.getContext('2d')
  x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height)
  x.drawImage(bild, 0, 0, c.width, c.height)
  return new Promise((ok, fehler) => c.toBlob(b => (b ? ok(b) : fehler(new Error('Foto konnte nicht verkleinert werden.'))), 'image/jpeg', 0.82))
}

export async function hochladen(pfad, blob) {
  const { error } = await supabase.storage.from(BUCKET).upload(pfad, blob, { contentType: blob.type })
  if (error) throw new Error('Hochladen fehlgeschlagen: ' + error.message)
  return pfad
}

export async function fotosHochladen(ordner, objektId, dateien) {
  const pfade = []
  for (const d of dateien) pfade.push(await hochladen(`${ordner}/${objektId}/${crypto.randomUUID()}.jpg`, await bildKlein(d)))
  return pfade
}

export async function dateienLoeschen(pfade) {
  const p = (pfade || []).filter(Boolean)
  if (p.length) await supabase.storage.from(BUCKET).remove(p)
}

// Zeitlich begrenzte Adressen (1 Stunde), nur fuer Berechtigte
export async function signiert(pfade) {
  const p = [...new Set((pfade || []).filter(Boolean))]
  if (!p.length) return {}
  const { data } = await supabase.storage.from(BUCKET).createSignedUrls(p, 3600)
  return Object.fromEntries((data || []).filter(d => d.signedUrl).map(d => [d.path, d.signedUrl]))
}

export async function pdfOeffnen(pfad, name) {
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(pfad, 300, { download: name || true })
  if (error) throw new Error('Die Datei ist gerade nicht abrufbar.')
  window.location.assign(data.signedUrl)
}

export function blobSpeichern(blob, name) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url; a.download = name
  document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}
