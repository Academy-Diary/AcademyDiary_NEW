/** 00-common 10장 시각 형식. Zod 4.6의 `z.iso.time({ precision: -1 })` 동작도 여기서 고정한다(🔎 실측). */
import { describe, expect, it } from 'vitest';

import { IsoDate, IsoDateTimeRequest, IsoDateTimeResponse, IsoTime } from '../src/api/common/index.js';

const ok = (schema: { safeParse: (v: unknown) => { success: boolean } }, v: unknown) =>
  schema.safeParse(v).success;

describe('IsoDateTimeResponse (UTC Z + 밀리초 3자리)', () => {
  it('Date.toISOString() 형식만 통과', () => {
    expect(ok(IsoDateTimeResponse, new Date('2026-12-01T09:30:00Z').toISOString())).toBe(true);
    expect(ok(IsoDateTimeResponse, '2026-12-01T09:30:00.000Z')).toBe(true);
  });
  it('윤일 통과', () => {
    expect(ok(IsoDateTimeResponse, '2024-02-29T00:00:00.000Z')).toBe(true);
    expect(ok(IsoDateTimeResponse, '2023-02-29T00:00:00.000Z')).toBe(false);
  });
  it('오프셋·밀리초 없음·자릿수 다름은 거부', () => {
    expect(ok(IsoDateTimeResponse, '2026-12-01T18:30:00.000+09:00')).toBe(false);
    expect(ok(IsoDateTimeResponse, '2026-12-01T09:30:00Z')).toBe(false);
    expect(ok(IsoDateTimeResponse, '2026-12-01T09:30:00.0Z')).toBe(false);
  });
});

describe('IsoDateTimeRequest (오프셋 필수)', () => {
  it('Z·+09:00 허용', () => {
    expect(ok(IsoDateTimeRequest, '2026-12-01T09:30:00.000Z')).toBe(true);
    expect(ok(IsoDateTimeRequest, '2026-12-01T18:30:00+09:00')).toBe(true);
  });
  it('오프셋 없음·날짜만·잘못된 값은 거부', () => {
    expect(ok(IsoDateTimeRequest, '2026-12-01T18:30:00')).toBe(false);
    expect(ok(IsoDateTimeRequest, '2026-12-01')).toBe(false);
    expect(ok(IsoDateTimeRequest, '2026-13-01T00:00:00Z')).toBe(false);
    expect(ok(IsoDateTimeRequest, 1764581400000)).toBe(false);
  });
  it('윤일: 2024-02-29 통과, 2023-02-29 거부', () => {
    expect(ok(IsoDateTimeRequest, '2024-02-29T00:00:00+09:00')).toBe(true);
    expect(ok(IsoDateTimeRequest, '2023-02-29T00:00:00+09:00')).toBe(false);
  });
  it('초 이하 자릿수는 제한하지 않는다 (서버가 초 단위로 버림 — 00-common 10장)', () => {
    expect(ok(IsoDateTimeRequest, '2026-12-01T09:30:00.1Z')).toBe(true);
    expect(ok(IsoDateTimeRequest, '2026-12-01T09:30:00.123Z')).toBe(true);
    expect(ok(IsoDateTimeRequest, '2026-12-01T09:30:00.123456Z')).toBe(true);
    expect(ok(IsoDateTimeRequest, '2026-12-01T18:30:00.123456+09:00')).toBe(true);
    // 초는 필수 (RFC 3339)
    expect(ok(IsoDateTimeRequest, '2026-12-01T09:30Z')).toBe(false);
  });
  it('형식 오류 문구는 한국어', () => {
    const result = IsoDateTimeRequest.safeParse('2026-12-01T18:30:00');
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe('날짜와 시간 형식이 올바르지 않아요.');
  });
});

describe('IsoDate (YYYY-MM-DD)', () => {
  it('통과·거부', () => {
    expect(ok(IsoDate, '2012-03-15')).toBe(true);
    expect(ok(IsoDate, '2024-02-29')).toBe(true);
    expect(ok(IsoDate, '2023-02-29')).toBe(false);
    expect(ok(IsoDate, '20120315')).toBe(false);
    expect(ok(IsoDate, '2012-02-30')).toBe(false);
    expect(ok(IsoDate, '2012-3-15')).toBe(false);
  });
});

describe('IsoTime (HH:mm, 초 없음)', () => {
  it('HH:mm만 통과', () => {
    expect(ok(IsoTime, '19:00')).toBe(true);
    expect(ok(IsoTime, '00:00')).toBe(true);
    expect(ok(IsoTime, '23:59')).toBe(true);
  });
  it('초 포함·범위 밖·한 자리 시는 거부', () => {
    expect(ok(IsoTime, '19:00:00')).toBe(false);
    expect(ok(IsoTime, '24:00')).toBe(false);
    expect(ok(IsoTime, '9:00')).toBe(false);
    expect(ok(IsoTime, '19:60')).toBe(false);
  });
});
