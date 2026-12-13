import { csvCell, csvRow } from '../src/lib/csv';
import { buildShiftTimes, localDate, monthRange, weekStartOf } from '../src/lib/time';

describe('time helpers (company timezone Asia/Kolkata)', () => {
  it('builds a same-day shift', () => {
    const { startsAt, endsAt } = buildShiftTimes('2026-12-01', '09:00:00', '17:00:00');
    expect(startsAt.toISOString()).toBe('2026-12-01T03:30:00.000Z');
    expect(endsAt.toISOString()).toBe('2026-12-01T11:30:00.000Z');
  });

  it('rolls an overnight shift into the next day', () => {
    const { startsAt, endsAt } = buildShiftTimes('2026-12-01', '22:00:00', '06:00:00');
    expect(startsAt.toISOString()).toBe('2026-12-01T16:30:00.000Z');
    expect(endsAt.toISOString()).toBe('2026-12-02T00:30:00.000Z');
  });

  it('computes local dates, month ranges and week starts', () => {
    expect(localDate(new Date('2026-12-01T20:00:00Z'))).toBe('2026-12-02'); // 01:30 IST next day
    const { start, end } = monthRange('2026-12');
    expect(start.toISOString()).toBe('2026-11-30T18:30:00.000Z');
    expect(end.toISOString()).toBe('2026-12-31T18:30:00.000Z');
    expect(localDate(weekStartOf(new Date('2026-12-05T10:00:00Z')))).toBe('2026-11-30'); // Monday
  });
});

describe('csv helpers', () => {
  it('quotes cells containing commas, quotes and newlines', () => {
    expect(csvCell('Smith, Bob')).toBe('"Smith, Bob"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell('a\nb')).toBe('"a\nb"');
  });
  it('neutralises spreadsheet formulas', () => {
    expect(csvCell('=SUM(A1:A9)')).toBe("'=SUM(A1:A9)");
    expect(csvCell('@cmd')).toBe("'@cmd");
    expect(csvCell('+1')).toBe("'+1");
  });
  it('leaves numbers and empties alone', () => {
    expect(csvRow([1, -5, null, undefined, 'x'])).toBe('1,-5,,,x\r\n');
  });
});
