/**
 * 날짜·시각 표시 (design-system 7.4, 00-common 10장). **항상 한국 시간(Asia/Seoul)으로 표시**한다 — 기기 시간대 무시.
 * 서버 시점 값은 ISO 8601 UTC(`2026-12-01T09:30:00.000Z`), DATE는 `YYYY-MM-DD`(이미 KST 달력 날짜).
 * 잘못된 값이 와도 화면이 깨지지 않게 빈 문자열을 돌려준다.
 */
const TIME_ZONE = 'Asia/Seoul';
const LOCALE = 'ko-KR';
/** 한국은 일광절약시간이 없어 고정 +9시간 (00-common 10장) */
const KST_OFFSET_MS = 9 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

const dateFormat = new Intl.DateTimeFormat(LOCALE, {
  timeZone: TIME_ZONE,
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
});
const weekdayFormat = new Intl.DateTimeFormat(LOCALE, { timeZone: TIME_ZONE, weekday: 'short' });
const monthDayFormat = new Intl.DateTimeFormat(LOCALE, {
  timeZone: TIME_ZONE,
  month: 'long',
  day: 'numeric',
});
const timeFormat = new Intl.DateTimeFormat(LOCALE, {
  timeZone: TIME_ZONE,
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
});

const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * 시점(ISO 문자열·Date) 또는 날짜(`YYYY-MM-DD`)를 Date로. DATE는 KST 자정으로 본다.
 * 해석할 수 없으면 null.
 */
function toDate(value: string | Date | null | undefined): Date | null {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  if (typeof value !== 'string' || value.trim() === '') return null;
  const dateOnly = DATE_ONLY.exec(value);
  if (dateOnly) {
    const [, y, m, d] = dateOnly;
    const ms = Date.UTC(Number(y), Number(m) - 1, Number(d)) - KST_OFFSET_MS;
    const date = new Date(ms);
    // 2026-02-31처럼 없는 날짜는 거부
    return formatKstDateKey(date) === value ? date : null;
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** KST 달력 날짜 `YYYY-MM-DD` */
function formatKstDateKey(date: Date): string {
  return new Date(date.getTime() + KST_OFFSET_MS).toISOString().slice(0, 10);
}

function kstDayNumber(date: Date): number {
  return Math.floor((date.getTime() + KST_OFFSET_MS) / DAY_MS);
}

function weekday(date: Date): string {
  return weekdayFormat.format(date);
}

/** 오늘 KST 달력 날짜 `YYYY-MM-DD` (요청의 DATE 값·"오늘" 판단) */
export function todayKst(now: Date = new Date()): string {
  return formatKstDateKey(now);
}

/**
 * 날짜 — `2026. 12. 3.` (L-S5a 신청일 등). `withWeekday`면 `2026. 12. 3. (목)` (7.4 날짜 형식)
 */
export function formatDate(
  value: string | Date | null | undefined,
  options: { withWeekday?: boolean } = {},
): string {
  const date = toDate(value);
  if (!date) return '';
  const base = dateFormat.format(date);
  return options.withWeekday ? `${base} (${weekday(date)})` : base;
}

/** 올해 날짜(목록) — `12월 3일 (목)`. `withWeekday: false`면 `12월 3일` */
export function formatMonthDay(
  value: string | Date | null | undefined,
  options: { withWeekday?: boolean } = {},
): string {
  const date = toDate(value);
  if (!date) return '';
  const base = monthDayFormat.format(date);
  return options.withWeekday === false ? base : `${base} (${weekday(date)})`;
}

/** 시간 — 12시간제 `오후 4:30` */
export function formatTime(value: string | Date | null | undefined): string {
  const date = toDate(value);
  return date ? timeFormat.format(date) : '';
}

/** 날짜와 시간 — `2026. 12. 3. 오후 4:30` (서비스 알림 보낸 시각 등 — 00-layout 2.7) */
export function formatDateTime(value: string | Date | null | undefined): string {
  const date = toDate(value);
  return date ? `${dateFormat.format(date)} ${timeFormat.format(date)}` : '';
}

/**
 * 상대 시각 (알림·메시지 — 7.4): 1분 미만 "방금", 60분 미만 "N분 전", 오늘 "오후 4:30", 어제 "어제", 그 이전 "12월 3일".
 * 기기 시각이 서버보다 느려 미래 시점이 되면 "방금"으로 본다(00-common 10장 — 시각 차이 1차 허용).
 */
export function formatRelative(
  value: string | Date | null | undefined,
  now: Date = new Date(),
): string {
  const date = toDate(value);
  if (!date) return '';
  const diffMs = now.getTime() - date.getTime();
  if (diffMs < 60_000) return '방금';
  if (diffMs < 60 * 60_000) return `${Math.floor(diffMs / 60_000)}분 전`;
  const dayDiff = kstDayNumber(now) - kstDayNumber(date);
  if (dayDiff <= 0) return timeFormat.format(date);
  if (dayDiff === 1) return '어제';
  return monthDayFormat.format(date);
}
