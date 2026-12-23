import { useNavigate } from 'react-router-dom'
import { Download } from 'lucide-react'
import { pdfOeffnen } from '../lib/dateien'
import { wann } from '../lib/zeit'

const STATUS = {
  erledigt: { cls: '', text: '✓ Erledigt' },
  geplant: { cls: ' plan', text: '→ Geplant' },
  entfallen: { cls: ' warn', text: 'Entfallen' },
}

// Tabelle wie im Beispiel auf der Website: Objekt, Leistung, Datum, Status
export function EinsatzTabelle({ zeilen, mitPdf, leer }) {
  const navigate = useNavigate()
  if (!zeilen.length) return <div className="empty">{leer || 'Noch keine Einsätze vorhanden.'}</div>
  return (
    <div className={`tabelle${mitPdf ? ' mit-pdf' : ''}`}>
      <div className="zeile kopf" aria-hidden="true">
        <span>Objekt</span><span>Leistung</span><span>Datum</span><span>Status</span>{mitPdf && <span>PDF</span>}
      </div>
      {zeilen.map(e => (
        <div key={e.key} className="zeile">
          <button className="z-objekt" onClick={() => navigate(`/objekt/${e.objekt.id}`)}>{e.objekt.name}</button>
          <span className="z-leistung">{e.leistung}{e.hinweis ? <em>{e.hinweis}</em> : null}</span>
          <span className="z-datum">{wann(e.datum, e.zeit)}</span>
          <span className="z-status"><span className={`pille${STATUS[e.status].cls}`}>{STATUS[e.status].text}</span></span>
          {mitPdf && (
            <span className="z-pdf">
              {e.protokoll?.pdf_pfad
                ? <PdfKnopf pfad={e.protokoll.pdf_pfad} name={`${e.protokoll.nummer || 'Protokoll'}.pdf`} />
                : null}
            </span>
          )}
        </div>
      ))}
    </div>
  )
}

export function PdfKnopf({ pfad, name, text = 'PDF' }) {
  return (
    <button className="btn-klein" onClick={() => pdfOeffnen(pfad, name).catch(e => alert(e.message))} aria-label={`${name} herunterladen`}>
      <Download />{text}
    </button>
  )
}

export function Fotos({ urls }) {
  if (!urls?.length) return null
  return (
    <div className="fotos">
      {urls.map((u, i) => <a key={u} href={u} target="_blank" rel="noopener noreferrer"><img src={u} alt={`Foto ${i + 1}`} loading="lazy" /></a>)}
    </div>
  )
}
