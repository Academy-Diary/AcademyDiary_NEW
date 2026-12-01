/**
 * 시각·날짜 형식 (00-common 10장).
 * - DATETIME(시점): 응답은 항상 UTC `Z` + 밀리초 3자리(`Date.toISOString()`), 요청은 오프셋 필수(`Z` 또는 `+09:00`)
 * - DATE: KST 달력 날짜 `YYYY-MM-DD`
 * - TIME: KST 벽시계 `HH:mm` (초 없음)
 */
import { z } from 'zod';

/** 응답의 시점 — `2026-12-01T09:30:00.000Z` */
export const IsoDateTimeResponse = z.iso.datetime({ precision: 3 });

/** 요청의 시점 — 오프셋 필수. 오프셋 없는 값(`2026-12-01T18:30:00`)은 거부 */
export const IsoDateTimeRequest = z.iso.datetime({
  offset: true,
  error: '날짜와 시간 형식이 올바르지 않아요.',
});

/** 날짜 — `2012-03-15` */
export const IsoDate = z.iso.date({ error: '날짜 형식이 올바르지 않아요.' });

/** 시각 — `19:00` */
export const IsoTime = z.iso.time({ precision: -1, error: '시간 형식이 올바르지 않아요.' });
