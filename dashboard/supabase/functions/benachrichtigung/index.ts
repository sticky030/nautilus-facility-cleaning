// Supabase Edge Function "benachrichtigung", nur fuer Administratoren.
// { art: 'protokoll' | 'hinweis', id }: E-Mail an den Kunden, wenn er sie eingeschaltet hat.
// Geheimnisse SMTP_BENUTZER und SMTP_PASSWORT (IONOS-Postfach) stehen in Supabase unter Edge Functions, Secrets.
import { createClient } from 'npm:@supabase/supabase-js@2'
import nodemailer from 'npm:nodemailer@6'

const PORTAL = 'https://dashboard.nautilus-facility.de'
const kopf = {
  'Access-Control-Allow-Origin': PORTAL,
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Content-Type': 'application/json',
}
const antwort = (daten: unknown, status = 200) => new Response(JSON.stringify(daten), { status, headers: kopf })

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: kopf })
  try {
    // Alle Abfragen laufen mit den Rechten des angemeldeten Administrators
    const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
      global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
      auth: { persistSession: false },
    })
    const { data: darf } = await db.rpc('is_admin')
    if (darf !== true) return antwort({ fehler: 'Keine Berechtigung.' }, 403)

    const { art, id } = await req.json()
    const KUNDE = 'objekte ( id, name, hausverwaltungen ( email, ansprechpartner, benachrichtigung, user_id ) )'
    const { data: z } = art === 'hinweis'
      ? await db.from('schadensmeldungen').select(`titel, beschreibung, ${KUNDE}`).eq('id', id).maybeSingle()
      : await db.from('protokolle').select(`datum, nummer, maengel, ${KUNDE}`).eq('id', id).maybeSingle()
    // deno-lint-ignore no-explicit-any
    const e = z as any
    const kunde = e?.objekte?.hausverwaltungen
    const user = Deno.env.get('SMTP_BENUTZER')?.trim(), pass = Deno.env.get('SMTP_PASSWORT')?.trim()
    if (!kunde?.benachrichtigung || !kunde.email || !kunde.user_id || !user || !pass) return antwort({ gesendet: false })

    const objekt = e.objekte.name
    const link = `${PORTAL}/objekt/${e.objekte.id}?bereich=${art === 'hinweis' ? 'hinweise' : 'protokolle'}`
    const tag = e.datum ? e.datum.split('-').reverse().join('.') : ''
    const betreff = art === 'hinweis' ? `Hinweis zu ${objekt}` : `Reinigungsprotokoll ${objekt}, ${tag}`
    const inhalt = art === 'hinweis'
      ? `bei der Reinigung von ${objekt} ist uns etwas aufgefallen:\n\n${e.titel}${e.beschreibung && e.beschreibung !== e.titel ? `\n${e.beschreibung}` : ''}\n\nDen Hinweis finden Sie in Ihrem Kundenportal:`
      : `die Reinigung von ${objekt} am ${tag} ist erledigt.${e.maengel ? `\n\nAuffälligkeit: ${e.maengel}` : ''}\n\nDas Protokoll liegt in Ihrem Kundenportal bereit:`
    const gruss = `Guten Tag${kunde.ansprechpartner ? ` ${kunde.ansprechpartner}` : ''},\n\n${inhalt}\n`
    const schluss = '\n\nViele Grüße\nPhilipp De Boer\nNautilus Facility Cleaning\n0176 2284 4636'
    // Pflichtangaben (§ 35a GmbHG): IONOS setzt die Signatur nur im Webmail, hier deshalb in gleicher Schreibweise
    const recht = 'Nautilus Security UG (haftungsbeschränkt) · Geschäftsbereich Nautilus Facility Cleaning · Vincent-van-Gogh-Str. 14, 13057 Berlin · Amtsgericht Charlottenburg, HRB 282199 B · Geschäftsführer: Philipp De Boer · Diese E-Mails können Sie im Portal unter Einstellungen abschalten.'
    const text = `${gruss}${link}${schluss}\n\n${recht}`
    const h = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/\r?\n/g, '<br>')
    const html = `<div style="font-family:system-ui,-apple-system,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif;font-size:13px;line-height:1.4;color:#000">${h(gruss)}<a href="${h(link)}">${h(link)}</a>${h(schluss)}<br><br><span style="font-size:8pt;color:#8a9299">${h(recht)}</span></div>`

    await nodemailer.createTransport({ host: 'smtp.ionos.de', port: 465, secure: true, auth: { user, pass } })
      .sendMail({ from: { name: 'Nautilus Facility Cleaning', address: user }, to: kunde.email, subject: betreff, text, html })
    return antwort({ gesendet: true })
  } catch (e) {
    console.error('benachrichtigung', e)
    const login = (e as { code?: string })?.code === 'EAUTH'
    return antwort({ fehler: login ? 'Das Postfach-Passwort in Supabase stimmt nicht.' : 'Der Mailversand hat nicht geklappt.' }, 500)
  }
})
