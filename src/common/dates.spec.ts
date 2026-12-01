import { isRealDate, resolveDate, shortDay } from './dates';

describe('isRealDate', () => {
  it('accepts a day that exists and turns away one that does not', () => {
    expect(isRealDate('2024-02-29')).toBe(true);
    expect(isRealDate('2025-02-29')).toBe(false);
    expect(isRealDate('2025-1-5')).toBe(false);
  });
});

describe('resolveDate', () => {
  const today = '2026-12-01';

  it('passes a real YYYY-MM-DD date through, future or not', () => {
    expect(resolveDate('2025-01-15', today)).toBe('2025-01-15');
    expect(resolveDate('2099-01-01', today)).toBe('2099-01-01');
  });

  it('rejects a YYYY-MM-DD date that does not exist', () => {
    expect(resolveDate('2025-02-31', today)).toBeUndefined();
  });

  it('understands today and yesterday, ignoring case and spaces', () => {
    expect(resolveDate('today', today)).toBe('2026-12-01');
    expect(resolveDate(' Yesterday ', today)).toBe('2026-11-30');
  });

  it.each([
    ['-1', '2026-11-30'],
    ['-2', '2026-11-29'],
    ['-3d', '2026-11-28'],
    ['2d', '2026-11-29'],
    ['2 d', '2026-11-29'],
    ['1 day ago', '2026-11-30'],
    ['10 days ago', '2026-11-21'],
    ['3 days', '2026-11-28'],
  ])('reads %p as days back', (input, expected) => {
    expect(resolveDate(input, today)).toBe(expected);
  });

  it('crosses month and leap-day boundaries', () => {
    expect(resolveDate('-1', '2024-03-01')).toBe('2024-02-29');
    expect(resolveDate('yesterday', '2027-01-01')).toBe('2026-12-31');
  });

  it.each(['2', '', 'last week', 'sat', '-', '2 weeks ago', '2026-12'])(
    'does not guess at %p',
    (input) => {
      expect(resolveDate(input, today)).toBeUndefined();
    },
  );
});

describe('shortDay', () => {
  it('formats a date as weekday, day and month', () => {
    expect(shortDay('2026-11-30')).toBe('Mon 30 Nov');
    expect(shortDay('2024-02-29')).toBe('Thu 29 Feb');
  });
});
