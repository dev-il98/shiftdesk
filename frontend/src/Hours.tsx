import { Fragment, useEffect, useState } from 'react';
import { api } from './api';
import { fmtDay, fmtDuration, fmtTime, today } from './time';
import type { Report, User } from './types';

const STATUS_LABEL = { present: 'Present', open: 'Clocked in', absent: 'Absent', scheduled: 'Scheduled' } as const;

export function Hours({ me, tz }: { me: User; tz: string }) {
  const [month, setMonth] = useState(() => today(tz).slice(0, 7));
  const [report, setReport] = useState<Report | null>(null);
  const [expanded, setExpanded] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    if (!/^\d{4}-\d{2}$/.test(month)) return;
    setReport(null);
    api.get<Report>(`/reports/overtime?month=${month}`).then((r) => { setReport(r); setError(''); })
      .catch((e) => setError(e instanceof Error ? e.message : 'Could not load the report'));
  }, [month]);

  async function exportCsv() {
    setExporting(true);
    try { await api.downloadCsv(month); } catch (e) { setError(e instanceof Error ? e.message : 'Export failed'); }
    finally { setExporting(false); }
  }

  return (
    <section aria-label="Hours and overtime">
      <div className="toolbar">
        <h2>{me.role === 'employee' ? 'My hours' : 'Hours and overtime'}</h2>
        <div className="btn-row">
          <label className="inline">Month <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} /></label>
          <button className="btn" onClick={exportCsv} disabled={exporting}>{exporting ? 'Preparing…' : 'Download CSV'}</button>
        </div>
      </div>
      <p className="error" role="alert">{error}</p>
      {report && (
        <p className="muted small">
          Rule: overtime after {fmtDuration(report.rule.dailyThresholdMin)} a day, then after {fmtDuration(report.rule.weeklyThresholdMin)} a week. Overtime pays ×{report.rule.multiplier}.
        </p>
      )}
      <div className="panel table-wrap">
        <table>
          <thead>
            <tr><th>Employee</th><th className="num">Worked</th><th className="num">Regular</th><th className="num">Overtime</th><th className="num">Days present</th><th className="num">Absent</th><th className="num">Late</th></tr>
          </thead>
          <tbody>
            {report?.employees.map((e) => (
              <Fragment key={e.userId}>
                <tr>
                  <th scope="row">
                    <button className="link" aria-expanded={expanded === e.userId} onClick={() => setExpanded(expanded === e.userId ? null : e.userId)}>{e.name}</button>
                  </th>
                  <td className="num">{fmtDuration(e.totals.workedMin)}</td>
                  <td className="num">{fmtDuration(e.totals.regularMin)}</td>
                  <td className={`num ${e.totals.overtimeMin ? 'ot' : ''}`}>{fmtDuration(e.totals.overtimeMin)}</td>
                  <td className="num">{e.totals.daysPresent}</td>
                  <td className="num">{e.totals.daysAbsent}</td>
                  <td className="num">{e.totals.lateMin ? `${e.totals.lateMin}m` : '–'}</td>
                </tr>
                {expanded === e.userId && (
                  <tr className="detail"><td colSpan={7}>
                    <table className="days">
                      <thead><tr><th>Date</th><th>Status</th><th>In</th><th>Out</th><th className="num">Worked</th><th className="num">Overtime</th></tr></thead>
                      <tbody>
                        {e.days.map((d) => (
                          <tr key={d.date}>
                            <td>{fmtDay(d.date, { weekday: 'short', day: 'numeric', month: 'short' })}</td>
                            <td><span className={`chip ${d.status}`}>{STATUS_LABEL[d.status]}</span></td>
                            <td>{fmtTime(d.firstClockIn, tz)}</td>
                            <td>{fmtTime(d.lastClockOut, tz)}</td>
                            <td className="num">{d.workedMin ? fmtDuration(d.workedMin) : '–'}</td>
                            <td className={`num ${d.overtimeMin ? 'ot' : ''}`}>{d.overtimeMin ? fmtDuration(d.overtimeMin) : '–'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </td></tr>
                )}
              </Fragment>
            ))}
          </tbody>
        </table>
        {report && report.employees.length === 0 && <p className="empty">No shifts or attendance in this month.</p>}
        {!report && !error && <p className="empty">Loading…</p>}
      </div>
    </section>
  );
}
