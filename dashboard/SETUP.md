# Kundenportal dashboard.nautilus-facility.de

Stand: 23.12.2026. Aussehen wie das große Dashboard-Beispiel auf den Gewerbeseiten.

## Aufbau
- **Oberfläche:** `src/` (React, Vite). Veröffentlichen: Philipp führt `bash dashboard-deploy.sh` aus, Vercel baut automatisch.
- **Datenbank, Anmeldung, Dateien:** Supabase, Projekt „Nautilus-Dashboard“, Frankfurt. Zugriffsregeln in `supabase-update-2026-12.sql` (ausgeführt). Kunden sehen nur eigene Objekte, Verwaltung ist, wer in der Tabelle `admins` steht.
- **Server-Funktionen:** `supabase/functions/` (`kunde-zugang` = Zugangslink, `benachrichtigung` = E-Mail). Änderungen im Supabase-Editor einspielen. Der Schalter „Verify JWT with legacy secret“ muss bei beiden AUS sein, weil das Projekt neue Schlüssel nutzt. Die Berechtigung prüft jede Funktion selbst über `is_admin`.
- **E-Mail:** Geheimnisse `SMTP_BENUTZER` und `SMTP_PASSWORT` in Supabase (Edge Functions, Secrets). Fehlen sie, läuft alles normal, nur ohne E-Mail.

## Alltag (Verwaltung)
- **Kunden:** Kunde anlegen, Objekt anlegen, „Zugang“ klicken, Link an den Kunden schicken. Er vergibt sein Passwort selbst. Der Link gilt 24 Stunden und nur einmal.
- **Termine:** einzeln oder als Serie, bis 60 Termine. „Entfällt“ mit kurzem Grund für den Kunden.
- **Protokoll:** Objekt wählen, „Alle erledigt“, bei Bedarf Fotos und Auffälligkeiten, speichern. PDF entsteht automatisch, der Termin des Tages wird erledigt.
- **Hinweis:** Schaden mit Foto melden. „Behoben“ wird im Objekt unter Hinweise gesetzt.
- **Ansicht:** zeigt das Portal genau so, wie der Kunde es sieht.

## Regeln
- Fotos nur vom Objekt, keine Personen, Akten oder Bildschirme.
- Wird ein Kunde gelöscht, verschwinden auch Protokolle, Fotos und sein Zugang endgültig.
