import { useCallback, useEffect, useState } from 'react';
import { api } from './api';
import { fmtTime } from './time';
import type { AttendanceRecord } from './types';

export function ClockCard({ tz }: { tz: string }) {
  const [open, setOpen] = useState<AttendanceRecord | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const r = await api.get<{ records: AttendanceRecord[] }>('/attendance?limit=1');
    setOpen(r.records[0] && !r.records[0].clockOut ? r.records[0] : null);
  }, []);
  useEffect(() => { load().catch(() => {}); }, [load]);

  async function toggle() {
    setBusy(true);
    setError('');
    try {
      await api.post(open ? '/attendance/clock-out' : '/attendance/clock-in');
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel clock" aria-label="Clock in and out">
      <p>{open ? <>Clocked in since <strong>{fmtTime(open.clockIn, tz)}</strong></> : 'You are not clocked in.'}</p>
      <button className={open ? 'btn danger' : 'btn'} onClick={toggle} disabled={busy}>{open ? 'Clock out' : 'Clock in'}</button>
      <p className="error" role="alert">{error}</p>
    </section>
  );
}
