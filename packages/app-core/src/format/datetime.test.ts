// 날짜 표시 — 기기 시간대와 무관하게 KST (design-system 7.4, 00-common 10장)
import { describe, expect, it } from 'vitest';

import {
  formatDate,
  formatDateTime,
  formatMonthDay,
  formatRelative,
  formatTime,
  todayKst,
} from './datetime.js';

// 2026-12-03 15:05 KST (= 06:05Z, 목요일)
const AT = '2026-12-03T06:05:00.000Z';

describe('KST 날짜 표시', () => {
  it('날짜 `2026. 12. 3.` / 요일 포함 `2026. 12. 3. (목)`', () => {
    expect(formatDate(AT)).toBe('2026. 12. 3.');
    expect(formatDate(AT, { withWeekday: true })).toBe('2026. 12. 3. (목)');
  });

  it('UTC로는 전날이어도 KST 날짜로 표시한다 (2026-12-02T15:30Z = 12월 3일 00:30 KST)', () => {
    expect(formatDate('2026-12-02T15:30:00.000Z')).toBe('2026. 12. 3.');
  });

  it('DATE(`YYYY-MM-DD`)는 KST 달력 날짜 그대로', () => {
    expect(formatDate('2012-03-15')).toBe('2012. 3. 15.');
    expect(formatMonthDay('2026-12-03')).toBe('12월 3일 (목)');
  });

  it('시간 `오후 3:05`, 날짜와 시간 `2026. 12. 3. 오후 3:05`', () => {
    expect(formatTime(AT)).toBe('오후 3:05');
    expect(formatDateTime(AT)).toBe('2026. 12. 3. 오후 3:05');
    expect(formatTime('2026-12-02T15:00:00.000Z')).toBe('오전 12:00');
  });

  it('잘못된 값은 빈 문자열 (화면이 깨지지 않게)', () => {
    for (const bad of ['', 'abc', '2026-02-31', null, undefined, '2026-13-01']) {
      expect(formatDate(bad)).toBe('');
      expect(formatTime(bad)).toBe('');
      expect(formatRelative(bad)).toBe('');
    }
  });

  it('오늘 KST 날짜', () => {
    expect(todayKst(new Date('2026-12-02T15:30:00.000Z'))).toBe('2026-12-03');
  });
});

describe('상대 시각 (7.4)', () => {
  const now = new Date(AT);
  it.each([
    ['2026-12-03T06:04:30.000Z', '방금'],
    ['2026-12-03T06:10:00.000Z', '방금'], // 기기 시각이 느림 → 미래 시점
    ['2026-12-03T06:02:00.000Z', '3분 전'],
    ['2026-12-03T05:05:01.000Z', '59분 전'],
    ['2026-12-03T05:05:00.000Z', '오후 2:05'], // 오늘
    ['2026-12-02T15:00:00.000Z', '오전 12:00'], // 오늘 0시 (KST)
    ['2026-12-02T14:59:00.000Z', '어제'],
    ['2026-12-01T14:59:00.000Z', '12월 1일'], // 12월 1일 23:59 KST
    ['2026-11-30T15:00:00.000Z', '12월 1일'], // 12월 1일 0시 KST,
  ])('%s → %s', (value, expected) => {
    expect(formatRelative(value, now)).toBe(expected);
  });
});
