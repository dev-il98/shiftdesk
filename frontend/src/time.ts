// Everything on screen is shown in the company timezone the API reports,
// so a manager travelling abroad still sees the roster as the team lives it.

export function parts(iso: string | Date, tz: string) {
  const f = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
  });
  const p = Object.fromEntries(f.formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, minutes: Number(p.hour) * 60 + Number(p.minute) };
}

const utc = (d: string) => { const [y, m, day] = d.split('-').map(Number); return Date.UTC(y, m - 1, day); };
export const addDays = (d: string, n: number) => new Date(utc(d) + n * 86400000).toISOString().slice(0, 10);
export const mondayOf = (d: string) => addDays(d, -((new Date(utc(d)).getUTCDay() + 6) % 7));
export const today = (tz: string) => parts(new Date(), tz).date;

export const fmtDay = (d: string, opts: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', ...opts }).format(new Date(utc(d)));

export const hhmm = (min: number) =>
  `${String(Math.floor(min / 60) % 24).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;

export const fmtTime = (iso: string | null, tz: string) => (iso ? hhmm(parts(iso, tz).minutes) : '–');

export function fmtDuration(min: number) {
  if (min === 0) return '0h';
  const h = Math.floor(min / 60), m = min % 60;
  return m ? `${h}h ${String(m).padStart(2, '0')}m` : `${h}h`;
}

export interface Segment { date: string; start: number; end: number; shiftId: number; continuesFrom: boolean; continuesTo: boolean }

/** Split a shift into per-day pieces so an overnight shift shows on both days. */
export function segmentsOf(shift: { id: number; startsAt: string; endsAt: string }, tz: string): Segment[] {
  const s = parts(shift.startsAt, tz), e = parts(shift.endsAt, tz);
  if (s.date === e.date) return [{ date: s.date, start: s.minutes, end: e.minutes, shiftId: shift.id, continuesFrom: false, continuesTo: false }];
  const out: Segment[] = [{ date: s.date, start: s.minutes, end: 1440, shiftId: shift.id, continuesFrom: false, continuesTo: true }];
  if (e.minutes > 0) out.push({ date: e.date, start: 0, end: e.minutes, shiftId: shift.id, continuesFrom: true, continuesTo: false });
  return out;
}

export const kindOf = (startMin: number) => (startMin < 12 * 60 ? 'morning' : startMin < 18 * 60 ? 'evening' : 'night');
