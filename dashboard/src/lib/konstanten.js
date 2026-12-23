// Objektarten mit der Standard-Checkliste fuer das Reinigungsprotokoll.
// Je Objekt kann im Admin-Bereich eine eigene Liste hinterlegt werden.
export const ARTEN = {
  buero: {
    label: 'Büro', leistung: 'Bürofläche',
    bereiche: ['Arbeitsplätze und freie Flächen', 'Böden gesaugt und gewischt', 'Besprechungsräume', 'Empfang und Flur', 'Teeküche', 'Sanitärräume', 'Papierkörbe geleert', 'Türen, Griffe und Schalter'],
  },
  praxis: {
    label: 'Praxis', leistung: 'Praxisfläche',
    bereiche: ['Empfang und Wartebereich', 'Behandlungsräume, freie Flächen', 'Böden gesaugt und gewischt', 'Patienten-WC', 'Personal-WC', 'Personalraum und Teeküche', 'Papierkörbe geleert', 'Türen, Griffe und Schalter'],
  },
  kanzlei: {
    label: 'Kanzlei', leistung: 'Kanzleifläche',
    bereiche: ['Empfang und Wartebereich', 'Büros, freie Flächen (Akten bleiben liegen)', 'Besprechungsräume', 'Böden gesaugt und gewischt', 'Teeküche', 'Sanitärräume', 'Papierkörbe geleert', 'Türen, Griffe und Schalter'],
  },
  treppenhaus: {
    label: 'Treppenhaus', leistung: 'Treppenhaus',
    bereiche: ['Eingangsbereich und Haustür', 'Treppen und Podeste', 'Handläufe und Geländer', 'Aufzug', 'Fensterbänke innen', 'Kellergang', 'Müllraum', 'Briefkästen und Klingelanlage'],
  },
  sonstiges: {
    label: 'Sonstiges Objekt', leistung: 'Unterhaltsreinigung',
    bereiche: ['Böden gesaugt und gewischt', 'Freie Flächen', 'Sanitärräume', 'Papierkörbe geleert'],
  },
}

export const bereicheVon = objekt =>
  objekt?.bereiche?.length ? objekt.bereiche : (ARTEN[objekt?.art] || ARTEN.sonstiges).bereiche

export const leistungVon = objekt =>
  [objekt?.leistung || (ARTEN[objekt?.art] || ARTEN.sonstiges).leistung, objekt?.groesse].filter(Boolean).join(', ')

export const gebietVon = objekt => [objekt?.gebiet || objekt?.adresse, objekt?.gebiet ? objekt?.groesse : null].filter(Boolean).join(' · ')
