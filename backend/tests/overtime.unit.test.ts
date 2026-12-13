import { calcOvertime, workedMinutes, OvertimeRule } from '../src/services/overtime';

const rule: OvertimeRule = { dailyThresholdMin: 480, weeklyThresholdMin: 2400, multiplier: 1.5 };
const h = (hours: number) => hours * 60;

describe('workedMinutes', () => {
  it('subtracts the unpaid break', () => {
    expect(workedMinutes(new Date('2026-12-01T09:00:00Z'), new Date('2026-12-01T17:30:00Z'), 30)).toBe(480);
  });
  it('never goes negative', () => {
    expect(workedMinutes(new Date('2026-12-01T09:00:00Z'), new Date('2026-12-01T09:10:00Z'), 30)).toBe(0);
  });
  it('handles a shift that crosses midnight', () => {
    expect(workedMinutes(new Date('2026-12-01T16:30:00Z'), new Date('2026-12-02T00:30:00Z'), 45)).toBe(435);
  });
});

describe('calcOvertime', () => {
  it('has no overtime exactly at the daily threshold', () => {
    expect(calcOvertime([{ date: '2026-12-01', workedMin: h(8) }], rule)).toEqual([
      { date: '2026-12-01', workedMin: 480, regularMin: 480, overtimeMin: 0 },
    ]);
  });

  it('counts minutes over the daily threshold as overtime', () => {
    const [d] = calcOvertime([{ date: '2026-12-01', workedMin: h(10) }], rule);
    expect(d).toMatchObject({ regularMin: 480, overtimeMin: 120 });
  });

  it('spills into weekly overtime once regular minutes pass 40h', () => {
    // Mon-Fri 8h = 40h, then Saturday 4h: all of Saturday is weekly overtime.
    const days = ['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04']
      .map((date) => ({ date, workedMin: h(8) }))
      .concat({ date: '2026-12-05', workedMin: h(4) });
    const out = calcOvertime(days, rule);
    expect(out.slice(0, 5).every((d) => d.overtimeMin === 0)).toBe(true);
    expect(out[5]).toMatchObject({ regularMin: 0, overtimeMin: 240 });
  });

  it('splits a day that crosses the weekly threshold part-way', () => {
    const days = [
      { date: '2026-11-30', workedMin: h(8) },
      { date: '2026-12-01', workedMin: h(8) },
      { date: '2026-12-02', workedMin: h(8) },
      { date: '2026-12-03', workedMin: h(8) },
      { date: '2026-12-04', workedMin: h(7) },
      { date: '2026-12-05', workedMin: h(4) }, // 39h so far -> 1h regular, 3h overtime
    ];
    expect(calcOvertime(days, rule)[5]).toMatchObject({ regularMin: 60, overtimeMin: 180 });
  });

  it('does not count the same minute as both daily and weekly overtime', () => {
    // 5 x 10h = 50h worked. Daily OT = 5 x 2h = 10h. Regular = 40h, so no weekly OT on top.
    const days = ['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04'].map((date) => ({
      date,
      workedMin: h(10),
    }));
    const out = calcOvertime(days, rule);
    expect(out.reduce((n, d) => n + d.overtimeMin, 0)).toBe(h(10));
    expect(out.reduce((n, d) => n + d.regularMin, 0)).toBe(h(40));
  });

  it('resets the weekly count on Monday', () => {
    const out = calcOvertime(
      [
        { date: '2026-12-06', workedMin: h(8) }, // Sunday, end of one ISO week
        { date: '2026-12-07', workedMin: h(8) }, // Monday, new week
      ],
      { ...rule, weeklyThresholdMin: h(8) },
    );
    expect(out.map((d) => d.overtimeMin)).toEqual([0, 0]);
  });

  it('merges multiple entries on the same date and sorts by date', () => {
    const out = calcOvertime(
      [
        { date: '2026-12-02', workedMin: h(5) },
        { date: '2026-12-01', workedMin: h(1) },
        { date: '2026-12-02', workedMin: h(5) },
      ],
      rule,
    );
    expect(out.map((d) => d.date)).toEqual(['2026-12-01', '2026-12-02']);
    expect(out[1]).toMatchObject({ workedMin: h(10), overtimeMin: h(2) });
  });

  it('returns an empty list for no input', () => {
    expect(calcOvertime([], rule)).toEqual([]);
  });
});
