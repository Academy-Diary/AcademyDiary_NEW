/**
 * 로그인 실패 카운터 (01-auth 6.1·6.2 ☑️Q5·Q6 B·S-1·S-2, 00-common 14장).
 *
 * throttler는 요청마다 먼저 세고 확인·초기화 API가 없어(6.8.0 실측) 실패는 이 카운터가, 모든 요청 수는 throttler(A6·A7)가 맡는다.
 * 수치(실패만 셈, 15분 슬라이딩 → 15분 차단): 아이디 키 5회, IP 키 30회 — 아래 `LOGIN_*_FAILURE_POLICY`.
 *
 * 로그인 흐름(01-auth 3.1, A6): ③ `acquire([id, ip])` — 차단이면 비밀번호를 확인하지 않고 429 + `Retry-After`,
 * 아니면 **실패 1회를 미리 기록(예약)** 하고 통과(☑️S-1: 같은 순간 들어온 요청도 한도를 넘는 만큼은 429) →
 * ⑤ 실패면 그대로(예약이 실패 기록) → ⑥ 성공이면 `reset(id)` + `release(ip, reservation)`(IP는 이 요청의 예약 1회만 되돌림).
 *
 * - 계정을 영구 잠그지 않는다. 차단은 한도에 닿은 실패 시각부터 15분이고, 차단 시간 ≥ 구간이라(지금 둘 다 15분) 풀릴 때 구간 안 실패도 모두 빠져 처음부터 다시 센다.
 * - 차단 중에는 기록하지 않고 차단을 늘리지 않는다. 예약은 진행 중인 성공 로그인도 잠깐 센다(같은 IP 동시 검증 30개 초과분은 429 — 의도된 대가).
 * - **인터페이스(추상 클래스 = DI 토큰) 뒤에 둔다**: 지금은 메모리(`MemoryLoginFailureLimiter`, 단일 인스턴스),
 *   실서버 다중 인스턴스가 되면 공유 저장소 구현으로 바꾼다(그때 `acquire`는 원자 연산이어야 한다). 그래서 메서드는 모두 비동기다. 재시작하면 기록이 사라진다(허용).
 * - 메모리 상한: 키 1만 개. 넘으면 이번 요청이 기록한 키를 빼고 **차단 중이 아닌 키 중** 가장 오래 쓰지 않은 것부터, 그런 키가 없으면 가장 오래된 차단 키를 버린다(☑️S-2·R1-1). 만료 키는 1분마다 정리.
 * - 키에는 사용자 입력(아이디)이 들어간다 — 키·카운터 상태를 로그에 넣지 않는다.
 */
import { performance } from 'node:perf_hooks';

import { normalizeIp } from '@nestjs/throttler';

/** 키별 수치: 슬라이딩 구간(`windowMs`) 안 실패가 `limit`에 닿으면 `blockMs` 동안 차단 (밀리초) */
export interface FailurePolicy {
  readonly limit: number;
  readonly windowMs: number;
  readonly blockMs: number;
}

export interface FailureKey {
  readonly id: string;
  readonly policy: FailurePolicy;
}

/** `acquire`가 남긴 예약 1회 (성공 시 `release`에 돌려준다). 예약마다 고유한 불투명 값 — 같은 예약을 두 번 돌려줘도 한 번만 되돌린다 */
export interface FailureReservation {
  readonly id: number;
}

export type FailureCheck =
  | { readonly blocked: false; readonly reservation: FailureReservation }
  | { readonly blocked: true; readonly retryAfterSeconds: number };

const FIFTEEN_MINUTES_MS = 15 * 60 * 1000;

export const LOGIN_ID_FAILURE_POLICY: FailurePolicy = Object.freeze({ limit: 5, windowMs: FIFTEEN_MINUTES_MS, blockMs: FIFTEEN_MINUTES_MS });
export const LOGIN_IP_FAILURE_POLICY: FailurePolicy = Object.freeze({ limit: 30, windowMs: FIFTEEN_MINUTES_MS, blockMs: FIFTEEN_MINUTES_MS });

/** IP를 알 수 없을 때(소켓이 이미 닫힌 경우 등 `req.ip`가 비어 있음)의 키 — 이런 요청끼리는 한 버킷을 쓴다 */
export const UNKNOWN_IP = 'unknown';

/** 아이디 키. `loginId`는 shared `LoginRequestSchema`가 trim·소문자로 정규화한 값을 넘긴다 */
export function loginIdFailureKey(normalizedLoginId: string): FailureKey {
  return { id: `login:id:${normalizedLoginId}`, policy: LOGIN_ID_FAILURE_POLICY };
}

/** IP 키. throttler와 같은 정규화(`normalizeIp` — IPv6는 /64 대역, IPv4 매핑 주소는 IPv4로). `req.ip`(trust proxy 반영)를 넘긴다 */
export function loginIpFailureKey(ip: string | undefined): FailureKey {
  const normalized = typeof ip === 'string' && ip !== '' ? normalizeIp(ip) : UNKNOWN_IP;
  return { id: `login:ip:${normalized}`, policy: LOGIN_IP_FAILURE_POLICY };
}

/** 실패 카운터 계약 (DI 토큰). 구현을 바꿔도 로그인 흐름은 그대로 */
export abstract class LoginFailureLimiter {
  /**
   * 키 중 하나라도 차단 중이면 아무것도 기록하지 않고 차단 + 가장 늦게 풀리는 키까지 남은 초(올림, 최소 1).
   * 아니면 각 키에 실패 1회를 예약 기록하고 통과(같은 키를 두 번 넘겨도 한 번만). 예약으로 한도에 닿은 키는 그 자리에서 차단된다.
   */
  abstract acquire(keys: readonly FailureKey[]): Promise<FailureCheck>;
  /** 키의 실패 기록·차단을 지운다 (로그인 성공 시 아이디 키) */
  abstract reset(key: FailureKey): Promise<void>;
  /**
   * `acquire`의 예약 1회를 되돌린다 (로그인 성공 시 IP 키). 그 예약이 한도에 닿아 건 차단이면 함께 푼다.
   * 다른 요청의 실패가 건 차단은 유지한다(예약을 빼서 한도 아래가 되더라도 — 보수적으로).
   */
  abstract release(key: FailureKey, reservation: FailureReservation): Promise<void>;
}

export const LOGIN_FAILURE_MAX_KEYS = 10_000;
export const LOGIN_FAILURE_SWEEP_INTERVAL_MS = 60 * 1000;

export interface MemoryLoginFailureLimiterOptions {
  /** 현재 시각(밀리초). 기본은 단조 시계(`performance.now`) — 벽시계를 맞춰도 차단 시간이 바뀌지 않게(QA A3 Y-1). 테스트는 가짜 시계를 넣는다 */
  now?: () => number;
  maxKeys?: number;
  sweepIntervalMs?: number;
}

interface Entry {
  /** 구간 안 실패(예약 포함) — 시각 오름차순, `reservation` = 예약 번호 */
  failures: { at: number; reservation: number }[];
  /** 차단 해제 시각. 0 = 차단 없음 */
  blockedUntil: number;
  /** 차단을 건 예약 번호 (그 예약을 release하면 차단도 푼다). 0 = 없음 */
  blockedBy: number;
  policy: FailurePolicy;
}

/**
 * 메모리 구현. `Map`의 삽입 순서를 LRU 순서로 쓴다(사용할 때 지웠다 다시 넣어 맨 뒤로).
 * `acquire`는 동기 코드로 확인과 기록을 한 번에 하므로 이벤트 루프 안에서 원자적이다.
 * 정리는 타이머 대신 **호출 때 마지막 정리로부터 1분이 지났으면** 한다 — 종료 시 타이머 정리가 필요 없고 가짜 시계로 시험할 수 있다.
 * Nest 등록은 이 클래스를 쓰는 모듈(A6 `AuthModule`)에서 `{ provide: LoginFailureLimiter, useValue: new MemoryLoginFailureLimiter() }`(단일 인스턴스).
 */
export class MemoryLoginFailureLimiter extends LoginFailureLimiter {
  readonly #entries = new Map<string, Entry>();
  readonly #now: () => number;
  readonly #maxKeys: number;
  readonly #sweepIntervalMs: number;
  #lastSweep: number;
  #lastReservation = 0;

  constructor(options: MemoryLoginFailureLimiterOptions = {}) {
    super();
    this.#now = options.now ?? (() => performance.now());
    this.#maxKeys = options.maxKeys ?? LOGIN_FAILURE_MAX_KEYS;
    this.#sweepIntervalMs = options.sweepIntervalMs ?? LOGIN_FAILURE_SWEEP_INTERVAL_MS;
    if (!Number.isInteger(this.#maxKeys) || this.#maxKeys < 1) {
      throw new RangeError('maxKeys는 1 이상의 정수여야 합니다');
    }
    this.#lastSweep = this.#now();
  }

  /** 지금 보관 중인 키 수 (테스트·관측용 — 키 이름은 내보내지 않는다) */
  get size(): number {
    return this.#entries.size;
  }

  acquire(keys: readonly FailureKey[]): Promise<FailureCheck> {
    const now = this.#now();
    this.#sweepIfDue(now);
    const unique = [...new Map(keys.map((key) => [key.id, key])).values()];
    let remainingMs = 0;
    for (const key of unique) {
      const entry = this.#touch(key.id);
      if (entry && entry.blockedUntil > now) {
        remainingMs = Math.max(remainingMs, entry.blockedUntil - now);
      }
    }
    if (remainingMs > 0) {
      return Promise.resolve({ blocked: true, retryAfterSeconds: Math.max(1, Math.ceil(remainingMs / 1000)) });
    }
    const reservation = (this.#lastReservation += 1);
    for (const { id, policy } of unique) {
      const entry = this.#entries.get(id) ?? { failures: [], blockedUntil: 0, blockedBy: 0, policy };
      this.#entries.set(id, entry);
      Object.assign(entry, { policy, blockedUntil: 0, blockedBy: 0 });
      entry.failures = entry.failures.filter((failure) => failure.at > now - policy.windowMs);
      entry.failures.push({ at: now, reservation });
      if (entry.failures.length >= policy.limit) {
        Object.assign(entry, { blockedUntil: now + policy.blockMs, blockedBy: reservation });
      }
    }
    this.#evictOverflow(now, new Set(unique.map((key) => key.id)));
    return Promise.resolve({ blocked: false, reservation: { id: reservation } });
  }

  reset(key: FailureKey): Promise<void> {
    this.#entries.delete(key.id);
    return Promise.resolve();
  }

  release(key: FailureKey, reservation: FailureReservation): Promise<void> {
    const entry = this.#entries.get(key.id);
    // 예약 번호로 찾는다 — 이미 돌려줬거나 없으면(정리·reset·밀려남) 할 일 없음 (QA R1-2)
    const index = entry ? entry.failures.findIndex((failure) => failure.reservation === reservation.id) : -1;
    if (entry && index !== -1) {
      entry.failures.splice(index, 1);
      // 이 예약이 한도에 닿아 건 차단이면 함께 푼다 (다른 요청의 실패가 건 차단은 유지)
      if (entry.blockedBy === reservation.id) Object.assign(entry, { blockedUntil: 0, blockedBy: 0 });
      if (entry.failures.length === 0 && entry.blockedUntil === 0) this.#entries.delete(key.id);
    }
    return Promise.resolve();
  }

  /** 있으면 LRU 맨 뒤로 옮기고 돌려준다 (없는 키는 만들지 않는다) */
  #touch(id: string): Entry | undefined {
    const entry = this.#entries.get(id);
    if (entry) {
      this.#entries.delete(id);
      this.#entries.set(id, entry);
    }
    return entry;
  }

  /**
   * 상한을 넘으면 차단 아닌 키(오래된 순)부터, 그래도 넘으면 차단 키(오래된 순)를 버린다 (☑️S-2).
   * **이번 `acquire`가 기록한 키(`keep`)는 버리지 않는다**(QA R1-1): 차단 키로 가득 찼을 때 새 키가 바로 버려져 카운터 전체가 꺼지지 않게
   */
  #evictOverflow(now: number, keep: ReadonlySet<string>): void {
    for (const evictBlocked of [false, true]) {
      for (const [id, entry] of this.#entries) {
        if (this.#entries.size <= this.#maxKeys) return;
        if (!keep.has(id) && (evictBlocked || entry.blockedUntil <= now)) this.#entries.delete(id);
      }
    }
  }

  /** 차단이 끝났고 구간 안 실패가 없는 키를 지운다 */
  #sweepIfDue(now: number): void {
    if (now - this.#lastSweep < this.#sweepIntervalMs) return;
    this.#lastSweep = now;
    for (const [id, entry] of this.#entries) {
      const lastFailure = entry.failures.at(-1);
      const counting = lastFailure !== undefined && lastFailure.at > now - entry.policy.windowMs;
      if (entry.blockedUntil <= now && !counting) {
        this.#entries.delete(id);
      }
    }
  }
}
