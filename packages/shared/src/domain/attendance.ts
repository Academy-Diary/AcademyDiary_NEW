/** 강의실 출석 판정 기본값 (분). 강사가 강의실 설정에서 변경 가능. */
export const DEFAULT_ATTENDANCE_RULE = {
  /** 수업 시작 N분 전부터 인증 가능 */
  checkinOpenBeforeMin: 10,
  /** 수업 시작 후 N분까지 출석, 이후 지각 */
  presentUntilAfterStartMin: 10,
  /** 수업 종료 후 N분까지 지각, 이후 결석 */
  lateUntilAfterEndMin: 30,
} as const;

export const AttendanceStatus = {
  PRESENT: 'PRESENT',
  LATE: 'LATE',
  ABSENT: 'ABSENT',
} as const;
export type AttendanceStatus = (typeof AttendanceStatus)[keyof typeof AttendanceStatus];
