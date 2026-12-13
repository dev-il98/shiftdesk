import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { api } from './api';
import { addDays, fmtDay, hhmm, kindOf, mondayOf, parts, segmentsOf, today, type Segment } from './time';
import type { Shift, Template, User } from './types';

const isManager = (u: User) => u.role === 'admin' || u.role === 'manager';

export function Roster({ me, tz }: { me: User; tz: string }) {
  const manager = isManager(me);
  const [weekStart, setWeekStart] = useState(() => mondayOf(today(tz)));
  const [people, setPeople] = useState<User[]>([me]);
  const [templates, setTemplates] = useState<Template[]>([]);
  const [shifts, setShifts] = useState<Shift[]>([]);
  const [error, setError] = useState('');

  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)), [weekStart]);

  const loadShifts = useCallback(async () => {
    try {
      const r = await api.get<{ shifts: Shift[] }>(`/shifts?from=${weekStart}&to=${addDays(weekStart, 6)}&limit=500`);
      setShifts(r.shifts);
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load shifts');
    }
  }, [weekStart]);

  useEffect(() => { loadShifts(); }, [loadShifts]);
  useEffect(() => {
    api.get<{ templates: Template[] }>('/shift-templates').then((r) => setTemplates(r.templates)).catch(() => {});
    if (manager) {
      api.get<{ users: User[] }>('/users').then((r) => setPeople(r.users.filter((u) => u.role === 'employee'))).catch(() => {});
    }
  }, [manager]);

  const cells = useMemo(() => {
    const map = new Map<string, (Segment & { shift: Shift })[]>();
    for (const shift of shifts) {
      for (const seg of segmentsOf(shift, tz)) {
        const key = `${shift.userId}|${seg.date}`;
        map.set(key, [...(map.get(key) ?? []), { ...seg, shift }]);
      }
    }
    return map;
  }, [shifts, tz]);

  async function remove(shift: Shift, who: string) {
    if (!window.confirm(`Remove ${who}'s shift on ${fmtDay(parts(shift.startsAt, tz).date, { weekday: 'short', day: 'numeric', month: 'short' })}?`)) return;
    try {
      await api.del(`/shifts/${shift.id}`);
      await loadShifts();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not remove the shift');
    }
  }

  const todayStr = today(tz);
  return (
    <section aria-label="Weekly roster">
      <div className="toolbar">
        <h2>Week of {fmtDay(weekStart, { day: 'numeric', month: 'long', year: 'numeric' })}</h2>
        <div className="btn-row">
          <button className="btn quiet" onClick={() => setWeekStart(addDays(weekStart, -7))} aria-label="Previous week">Previous</button>
          <button className="btn quiet" onClick={() => setWeekStart(mondayOf(todayStr))}>This week</button>
          <button className="btn quiet" onClick={() => setWeekStart(addDays(weekStart, 7))} aria-label="Next week">Next</button>
        </div>
      </div>
      <p className="error" role="alert">{error}</p>

      <div className="roster panel" role="table" aria-label="Shifts by person and day">
        <div className="roster-row head" role="row">
          <div role="columnheader" className="name-col">Team</div>
          {days.map((d) => (
            <div role="columnheader" key={d} className={d === todayStr ? 'day today' : 'day'}>
              {fmtDay(d, { weekday: 'short' })} <span className="muted">{fmtDay(d, { day: 'numeric', month: 'short' })}</span>
            </div>
          ))}
        </div>
        {people.map((p) => (
          <div className="roster-row" role="row" key={p.id}>
            <div role="rowheader" className="name-col">{p.name}</div>
            {days.map((d) => (
              <div role="cell" className="cell" key={d}>
                {(cells.get(`${p.id}|${d}`) ?? []).map((seg) => {
                  const label = `${p.name}, ${fmtDay(d, { weekday: 'long', day: 'numeric', month: 'long' })}, ${hhmm(seg.start)} to ${hhmm(seg.end === 1440 ? 0 : seg.end)}`;
                  const wide = seg.end - seg.start >= 420;
                  const cls = `bar ${kindOf(parts(seg.shift.startsAt, tz).minutes)}${seg.continuesFrom ? ' from' : ''}${seg.continuesTo ? ' to' : ''}`;
                  const style = { left: `${(seg.start / 1440) * 100}%`, width: `${((seg.end - seg.start) / 1440) * 100}%` };
                  const text = wide ? `${hhmm(seg.start)}–${hhmm(seg.end === 1440 ? 0 : seg.end)}` : '';
                  return manager ? (
                    <button key={`${seg.shiftId}-${seg.start}`} className={cls} style={style} aria-label={`${label}. Remove`} title={`${label} (click to remove)`} onClick={() => remove(seg.shift, p.name)}>{text}</button>
                  ) : (
                    <div key={`${seg.shiftId}-${seg.start}`} className={cls} style={style} role="img" aria-label={label} title={label}>{text}</div>
                  );
                })}
              </div>
            ))}
          </div>
        ))}
        {people.length === 0 && <p className="empty">No employees yet. Add them from the Users API.</p>}
      </div>
      <p className="legend muted small">
        <span className="swatch morning" /> Morning <span className="swatch evening" /> Evening <span className="swatch night" /> Night.
        Each cell is one 24-hour day, midnight to midnight; overnight shifts continue into the next day.
      </p>

      {manager && <AddShift people={people} templates={templates} defaultDate={weekStart} onAdded={loadShifts} />}
    </section>
  );
}

function AddShift({ people, templates, defaultDate, onAdded }: { people: User[]; templates: Template[]; defaultDate: string; onAdded: () => void }) {
  const [userId, setUserId] = useState('');
  const [templateId, setTemplateId] = useState('');
  const [date, setDate] = useState(defaultDate);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    try {
      await api.post('/shifts', { userId: Number(userId), templateId: Number(templateId), date });
      setMessage({ ok: true, text: 'Shift added.' });
      onAdded();
    } catch (err) {
      setMessage({ ok: false, text: err instanceof Error ? err.message : 'Could not add the shift' });
    }
  }

  return (
    <form className="panel add-shift" onSubmit={submit}>
      <h3>Add a shift</h3>
      <label>Employee
        <select value={userId} onChange={(e) => setUserId(e.target.value)} required>
          <option value="" disabled>Choose…</option>
          {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </label>
      <label>Shift
        <select value={templateId} onChange={(e) => setTemplateId(e.target.value)} required>
          <option value="" disabled>Choose…</option>
          {templates.map((t) => <option key={t.id} value={t.id}>{t.name} ({t.startTime}–{t.endTime})</option>)}
        </select>
      </label>
      <label>Date<input type="date" value={date} onChange={(e) => setDate(e.target.value)} required /></label>
      <button className="btn">Add shift</button>
      <p className={message?.ok ? 'ok' : 'error'} role="status">{message?.text}</p>
    </form>
  );
}
