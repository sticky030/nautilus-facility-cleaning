-- ============================================================
-- Nautilus Portal: Umbau Dezember 2026
-- Ersetzt die Rechte aus supabase-schema.sql. Mehrfach ausfuehrbar.
-- Supabase -> SQL Editor -> Run
-- ============================================================
begin;

-- 1. Administratoren ueber die Nutzer-ID statt ueber eine E-Mail im Regeltext
create table if not exists public.admins (
  user_id uuid primary key references auth.users(id) on delete cascade
);
alter table public.admins enable row level security;   -- keine Regel: niemand liest oder schreibt direkt
insert into public.admins (user_id)
  select id from auth.users where lower(email) = 'philipp.deboer97@yahoo.com' and email_confirmed_at is not null
  on conflict do nothing;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admins where user_id = (select auth.uid()))
$$;
revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

-- 2. Neue Felder
alter table public.hausverwaltungen
  add column if not exists email text,
  add column if not exists ansprechpartner text,
  add column if not exists funktion text,
  add column if not exists benachrichtigung boolean not null default false;

alter table public.objekte
  add column if not exists groesse text,
  add column if not exists turnus text,
  add column if not exists art text not null default 'buero',
  add column if not exists gebiet text,
  add column if not exists leistung text,
  add column if not exists bereiche text[];

alter table public.protokolle
  add column if not exists nummer text,
  add column if not exists zeit_von time,
  add column if not exists zeit_bis time,
  add column if not exists bereiche jsonb,
  add column if not exists maengel text,
  add column if not exists foto_pfade text[],
  add column if not exists pdf_pfad text;

alter table public.schadensmeldungen
  add column if not exists nummer text,
  add column if not exists foto_urls text[],
  add column if not exists dringend boolean not null default false,
  add column if not exists behoben_am timestamptz,
  add column if not exists foto_pfade text[];

create table if not exists public.termine (
  id           uuid primary key default gen_random_uuid(),
  objekt_id    uuid not null references public.objekte(id) on delete cascade,
  datum        date not null,
  zeit         time,
  leistung     text,
  status       text not null default 'geplant' check (status in ('geplant','erledigt','entfallen')),
  hinweis      text,
  protokoll_id uuid references public.protokolle(id) on delete set null,
  created_at   timestamptz not null default now()
);
create unique index if not exists termine_einmalig on public.termine (objekt_id, datum, (coalesce(zeit, '00:00'::time)));
create index if not exists protokolle_objekt on public.protokolle (objekt_id, datum desc);
create index if not exists schaden_objekt on public.schadensmeldungen (objekt_id);

-- 3. Alte oeffentliche Datei-Adressen in private Pfade umschreiben
update public.protokolle set pdf_pfad = split_part(pdf_url, '/object/public/fotos/', 2)
  where pdf_pfad is null and pdf_url like '%/object/public/fotos/%';
update public.schadensmeldungen s set foto_pfade = (
    select array_agg(split_part(u, '/object/public/fotos/', 2)) from unnest(coalesce(s.foto_urls, array[s.foto_url])) u
    where u like '%/object/public/fotos/%')
  where foto_pfade is null and (foto_urls is not null or foto_url is not null);

-- 4. Rechte: alle alten Regeln weg, neue nur fuer angemeldete Nutzer
do $$ declare r record; begin
  for r in select tablename, policyname from pg_policies where schemaname = 'public'
    and tablename in ('hausverwaltungen','objekte','protokolle','schadensmeldungen','fotos','termine','admins','belegnummern')
  loop execute format('drop policy %I on public.%I', r.policyname, r.tablename); end loop;
end $$;
alter table public.hausverwaltungen  enable row level security;
alter table public.objekte           enable row level security;
alter table public.protokolle        enable row level security;
alter table public.schadensmeldungen enable row level security;
alter table public.fotos             enable row level security;
alter table public.termine           enable row level security;

-- Objekte des angemeldeten Kunden
create or replace function public.meine_objekte() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select o.id from public.objekte o join public.hausverwaltungen h on h.id = o.hausverwaltung_id
  where h.user_id = (select auth.uid())
$$;
revoke all on function public.meine_objekte() from public, anon;
grant execute on function public.meine_objekte() to authenticated;

create policy kunde_liest on public.hausverwaltungen  for select to authenticated using (user_id = (select auth.uid()));
create policy kunde_liest on public.objekte           for select to authenticated using (id in (select public.meine_objekte()));
create policy kunde_liest on public.protokolle        for select to authenticated using (objekt_id in (select public.meine_objekte()));
create policy kunde_liest on public.schadensmeldungen for select to authenticated using (objekt_id in (select public.meine_objekte()));
create policy kunde_liest on public.termine           for select to authenticated using (objekt_id in (select public.meine_objekte()));

create policy admin_alles on public.hausverwaltungen  for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy admin_alles on public.objekte           for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy admin_alles on public.protokolle        for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy admin_alles on public.schadensmeldungen for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy admin_alles on public.fotos             for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy admin_alles on public.termine           for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));

grant select, insert, update, delete on public.termine to authenticated;
revoke all on public.hausverwaltungen, public.objekte, public.protokolle, public.schadensmeldungen, public.fotos, public.termine, public.admins from anon;
revoke all on public.admins from authenticated;

-- 5. Kunde darf nur diese drei eigenen Angaben aendern
create or replace function public.meine_einstellungen(p_ansprechpartner text, p_funktion text, p_benachrichtigung boolean) returns void
language sql security definer set search_path = '' as $$
  update public.hausverwaltungen
     set ansprechpartner = nullif(left(trim(p_ansprechpartner), 80), ''),
         funktion = nullif(left(trim(p_funktion), 80), ''),
         benachrichtigung = coalesce(p_benachrichtigung, false)
   where user_id = (select auth.uid())
$$;
revoke all on function public.meine_einstellungen(text, text, boolean) from public, anon;
grant execute on function public.meine_einstellungen(text, text, boolean) to authenticated;

-- 6. Belegnummern nur fuer Administratoren
create table if not exists public.belegnummern (prefix text not null, jahr int not null, laufnr int not null default 0, primary key (prefix, jahr));
alter table public.belegnummern enable row level security;
create or replace function public.next_beleg(p_prefix text) returns text
language plpgsql security definer set search_path = '' as $$
declare y int := extract(year from (now() at time zone 'Europe/Berlin'))::int; n int;
begin
  if not public.is_admin() then raise exception 'Keine Berechtigung'; end if;
  if p_prefix not in ('NFD','NFS') then raise exception 'Unbekanntes Praefix'; end if;
  insert into public.belegnummern (prefix, jahr, laufnr) values (p_prefix, y, 1)
    on conflict (prefix, jahr) do update set laufnr = public.belegnummern.laufnr + 1
    returning laufnr into n;
  return p_prefix || '-' || y || '-' || lpad(n::text, 3, '0');
end $$;
revoke all on function public.next_beleg(text) from public, anon;
grant execute on function public.next_beleg(text) to authenticated;

-- 7. Objektstatus folgt automatisch den offenen Hinweisen
create or replace function public.objektstatus_setzen() returns trigger
language plpgsql security definer set search_path = '' as $$
declare o uuid := coalesce(new.objekt_id, old.objekt_id);
begin
  update public.objekte set status = case
      when exists (select 1 from public.schadensmeldungen where objekt_id = o and not behoben and dringend) then 'dringend'
      when exists (select 1 from public.schadensmeldungen where objekt_id = o and not behoben) then 'hinweis'
      else 'ok' end
   where id = o;
  return null;
end $$;
revoke all on function public.objektstatus_setzen() from public, anon, authenticated;
drop trigger if exists schaden_status on public.schadensmeldungen;
create trigger schaden_status after insert or update or delete on public.schadensmeldungen
  for each row execute function public.objektstatus_setzen();
update public.objekte o set status = case
  when exists (select 1 from public.schadensmeldungen s where s.objekt_id = o.id and not s.behoben and s.dringend) then 'dringend'
  when exists (select 1 from public.schadensmeldungen s where s.objekt_id = o.id and not s.behoben) then 'hinweis' else 'ok' end;

-- 8. Keine automatische Kundenzuordnung bei Selbstregistrierung mehr (Zugang nur ueber Einladung)
drop function if exists public.handle_new_user() cascade;   -- entfernt auch den Trigger auf auth.users

-- 9. Dateien privat: Bucket nicht mehr oeffentlich, nur Bilder und PDF bis 10 MB
update storage.buckets set public = false, file_size_limit = 10485760,
  allowed_mime_types = array['image/jpeg','image/png','image/webp','application/pdf'] where id = 'fotos';
drop policy if exists "fotos_public_read" on storage.objects;
drop policy if exists "fotos_admin_write" on storage.objects;
drop policy if exists "nfc_admin_dateien" on storage.objects;
drop policy if exists "nfc_kunde_dateien" on storage.objects;
create policy "nfc_admin_dateien" on storage.objects for all to authenticated
  using (bucket_id = 'fotos' and (select public.is_admin())) with check (bucket_id = 'fotos' and (select public.is_admin()));
create policy "nfc_kunde_dateien" on storage.objects for select to authenticated
  using (bucket_id = 'fotos' and (storage.foldername(name))[2] in (select x::text from public.meine_objekte() x));

commit;

-- Kontrolle: Administrator eingetragen? Bucket privat? Welche Regeln gelten?
select (select count(*) from public.admins) as admins,
       (select public from storage.buckets where id = 'fotos') as bucket_oeffentlich,
       (select count(*) from pg_policies where schemaname = 'public') as regeln_tabellen,
       (select string_agg(policyname, ', ') from pg_policies where schemaname = 'storage') as regeln_dateien;

-- Rechte fuer die Server-Funktion kunde-zugang (nur das Noetigste)
grant usage on schema public to service_role;
grant select on public.admins to service_role;
grant select on public.hausverwaltungen to service_role;
grant update (user_id) on public.hausverwaltungen to service_role;
