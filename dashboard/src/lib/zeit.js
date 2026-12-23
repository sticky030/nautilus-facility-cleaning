import { format, differenceInCalendarDays, parseISO } from 'date-fns'
import { de } from 'date-fns/locale'

export const heuteISO = () => format(new Date(), 'yyyy-MM-dd')
const kurz = zeit => (zeit ? ` ${String(zeit).slice(0, 5)}` : '')

// "Heute 07:30", "Gestern 18:00", "Morgen 09:00", sonst "Do 14.01.2027 09:00"
export function wann(datum, zeit) {
  if (!datum) return ''
  const d = parseISO(datum)
  const tage = differenceInCalendarDays(d, new Date())
  const wort = { 0: 'Heute', '-1': 'Gestern', 1: 'Morgen' }[tage]
  return (wort || format(d, 'EEEEEE dd.MM.yyyy', { locale: de })) + kurz(zeit)
}
export const tag = datum => (datum ? format(parseISO(datum), 'dd.MM.yyyy') : '')
export const tagLang = datum => (datum ? format(parseISO(datum), 'EEEE, dd. MMMM yyyy', { locale: de }) : '')
export const monatLang = ym => format(parseISO(`${ym}-01`), 'MMMM yyyy', { locale: de })
export const uhr = d => format(d, 'HH:mm')
