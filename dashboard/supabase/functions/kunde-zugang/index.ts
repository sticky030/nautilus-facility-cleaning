// Supabase Edge Function "kunde-zugang", nur fuer Administratoren.
// { kunde_id }                  erstellt einen Zugangslink (24 Stunden, einmal nutzbar), verschickt selbst nichts
// { kunde_id, entfernen: true } loescht das Benutzerkonto des Kunden (vor dem Loeschen des Kunden)
import { createClient } from 'npm:@supabase/supabase-js@2'

const kopf = {
  'Access-Control-Allow-Origin': 'https://dashboard.nautilus-facility.de',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Content-Type': 'application/json',
}
const antwort = (daten: unknown, status = 200) => new Response(JSON.stringify(daten), { status, headers: kopf })

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: kopf })
  try {
    const url = Deno.env.get('SUPABASE_URL')!
    const alsNutzer = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, {
      global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
      auth: { persistSession: false },
    })
    const { data: darf } = await alsNutzer.rpc('is_admin')
    if (darf !== true) return antwort({ fehler: 'Keine Berechtigung.' }, 403)

    const db = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
    const { kunde_id, entfernen } = await req.json()
    const { data: kunde } = await db.from('hausverwaltungen').select('id, email, user_id').eq('id', kunde_id).maybeSingle()
    if (!kunde) return antwort({ fehler: 'Kunde nicht gefunden.' }, 404)

    const istAdmin = async (id: string) => !!(await db.from('admins').select('user_id').eq('user_id', id).maybeSingle()).data
    // Konto erst vom Kunden trennen, dann loeschen. Administratorkonten werden nie geloescht.
    const kontoLoeschen = async (id: string) => {
      const { error } = await db.from('hausverwaltungen').update({ user_id: null }).eq('id', kunde.id)
      if (error) throw error
      const { count } = await db.from('hausverwaltungen').select('id', { count: 'exact', head: true }).eq('user_id', id)
      if (!count && !(await istAdmin(id))) {
        const { error: e } = await db.auth.admin.deleteUser(id)
        if (e && e.status !== 404) throw e
      }
    }

    if (entfernen) {
      if (kunde.user_id) await kontoLoeschen(kunde.user_id)
      return antwort({ entfernt: true })
    }

    const email = (kunde.email ?? '').trim().toLowerCase()
    if (!email) return antwort({ fehler: 'Bitte zuerst eine E-Mail-Adresse beim Kunden eintragen.' }, 400)

    // E-Mail beim Kunden geaendert: altes Konto weg, damit die alte Adresse keinen Zugriff behaelt
    if (kunde.user_id) {
      const { data } = await db.auth.admin.getUserById(kunde.user_id)
      if (data?.user?.email?.toLowerCase() !== email) await kontoLoeschen(kunde.user_id)
    }

    let art = 'invite'
    let r = await db.auth.admin.generateLink({ type: 'invite', email })
    if (r.error) {   // Konto gibt es schon: Link zum Neuvergeben des Passworts
      art = 'recovery'
      r = await db.auth.admin.generateLink({ type: 'recovery', email })
    }
    if (r.error || !r.data.user) throw r.error ?? new Error('Kein Link erhalten')
    const konto = r.data.user.id

    if (await istAdmin(konto)) return antwort({ fehler: 'Diese E-Mail gehört zum Verwaltungskonto. Bitte eine andere Adresse eintragen.' }, 400)
    const { data: andere } = await db.from('hausverwaltungen').select('name').eq('user_id', konto).neq('id', kunde.id).limit(1)
    if (andere?.length) return antwort({ fehler: `Diese E-Mail gehört schon zum Kunden „${andere[0].name}“.` }, 400)

    const { error } = await db.from('hausverwaltungen').update({ user_id: konto }).eq('id', kunde.id)
    if (error) throw error
    return antwort({ schluessel: r.data.properties.hashed_token, art })
  } catch (e) {
    console.error('kunde-zugang', e)
    return antwort({ fehler: 'Der Zugang konnte nicht erstellt werden. Bitte später erneut versuchen.' }, 500)
  }
})
