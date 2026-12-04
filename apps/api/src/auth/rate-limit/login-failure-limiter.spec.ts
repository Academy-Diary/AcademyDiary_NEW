import { inspect } from 'node:util';

import {
  type FailureKey,
  type FailureReservation,
  LOGIN_FAILURE_MAX_KEYS,
  LOGIN_ID_FAILURE_POLICY,
  LOGIN_IP_FAILURE_POLICY,
  loginIdFailureKey,
  loginIpFailureKey,
  MemoryLoginFailureLimiter,
} from './login-failure-limiter.js';

const MINUTE = 60_000;

/** 가짜 시계 (계획 9장 — 벽시계 대신) */
function fakeClock(start = 1_000_000) {
  let now = start;
  return {
    now: () => now,
    advance: (ms: number) => {
      now += ms;
    },
  };
}

function setup(options: { maxKeys?: number } = {}) {
  const clock = fakeClock();
  const limiter = new MemoryLoginFailureLimiter({ now: clock.now, ...options });
  return { clock, limiter };
}

/** 실패한 로그인 n회 (acquire의 예약이 그대로 실패로 남는다) */
async function fail(limiter: MemoryLoginFailureLimiter, keys: FailureKey[], times: number) {
  for (let i = 0; i < times; i += 1) await limiter.acquire(keys);
}

const ID = loginIdFailureKey('daon_chief');
const IP = loginIpFailureKey('203.0.113.7');
/** 통과(예약 포함) */
const OPEN = { blocked: false, reservation: { id: expect.any(Number) as number } };

/** 통과한 acquire의 예약을 꺼낸다 */
async function reserve(limiter: MemoryLoginFailureLimiter, keys: FailureKey[]): Promise<FailureReservation> {
  const result = await limiter.acquire(keys);
  if (result.blocked) throw new Error('차단됨');
  return result.reservation;
}

describe('로그인 실패 수치 (01-auth 6.1)', () => {
  it('아이디 15분 5회·IP 15분 30회, 차단 15분', () => {
    expect(LOGIN_ID_FAILURE_POLICY).toEqual({ limit: 5, windowMs: 15 * MINUTE, blockMs: 15 * MINUTE });
    expect(LOGIN_IP_FAILURE_POLICY).toEqual({ limit: 30, windowMs: 15 * MINUTE, blockMs: 15 * MINUTE });
    expect(LOGIN_FAILURE_MAX_KEYS).toBe(10_000);
  });

  it('키: login:id:<아이디>, login:ip:<throttler와 같은 정규화 IP>', () => {
    expect(ID.id).toBe('login:id:daon_chief');
    expect(IP.id).toBe('login:ip:203.0.113.7');
    // IPv6는 /64 대역, IPv4 매핑 주소는 IPv4로 (throttler normalizeIp)
    expect(loginIpFailureKey('2001:db8:1:2:aaaa::1').id).toBe('login:ip:2001:db8:1:2::/64');
    expect(loginIpFailureKey('2001:db8:1:2:bbbb::9').id).toBe(loginIpFailureKey('2001:db8:1:2:aaaa::1').id);
    expect(loginIpFailureKey('::ffff:203.0.113.7').id).toBe(IP.id);
    expect(loginIpFailureKey(undefined).id).toBe('login:ip:unknown');
    expect(loginIpFailureKey('').id).toBe('login:ip:unknown');
  });
});

describe('MemoryLoginFailureLimiter', () => {
  it('acquire 5회째(아이디 한도)까지 통과하고 그 예약으로 차단 → 6번째는 429 + Retry-After 900초', async () => {
    const { limiter } = setup();
    for (let i = 0; i < 5; i += 1) await expect(limiter.acquire([ID, IP])).resolves.toEqual(OPEN);
    await expect(limiter.acquire([ID, IP])).resolves.toEqual({ blocked: true, retryAfterSeconds: 900 });
    // 다른 아이디는 같은 IP여도 막히지 않는다 (IP는 5회뿐)
    await expect(limiter.acquire([loginIdFailureKey('other'), IP])).resolves.toEqual(OPEN);
  });

  it('동시성(☑️S-1): 같은 순간 60개 → 비밀번호 확인은 5개만, 55개는 429', async () => {
    const { limiter } = setup();
    const results = await Promise.all(Array.from({ length: 60 }, () => limiter.acquire([ID, IP])));
    expect(results.filter((result) => !result.blocked)).toHaveLength(5);
    expect(results.filter((result) => result.blocked)).toHaveLength(55);
  });

  it('동시성: 서로 다른 아이디로 같은 순간 100개 → IP 한도 30개만 통과', async () => {
    const { limiter } = setup();
    const results = await Promise.all(Array.from({ length: 100 }, (_, i) => limiter.acquire([loginIdFailureKey(`u${i}`), IP])));
    expect(results.filter((result) => !result.blocked)).toHaveLength(30);
  });

  it('차단 중 acquire는 기록하지 않는다 (차단을 늘리지 않음)', async () => {
    const { clock, limiter } = setup();
    await fail(limiter, [ID], 5);
    clock.advance(10 * MINUTE);
    await fail(limiter, [ID], 10);
    await expect(limiter.acquire([ID])).resolves.toEqual({ blocked: true, retryAfterSeconds: 300 });
    clock.advance(5 * MINUTE);
    // 차단이 끝나면 처음부터 다시 센다 (영구 잠금 없음): 5회 통과, 6번째 차단
    for (let i = 0; i < 5; i += 1) await expect(limiter.acquire([ID])).resolves.toEqual(OPEN);
    await expect(limiter.acquire([ID])).resolves.toMatchObject({ blocked: true });
  });

  it('Retry-After는 남은 시간을 초로 올림, 차단 해제 시각에 풀린다', async () => {
    const { clock, limiter } = setup();
    await fail(limiter, [ID], 5);
    clock.advance(15 * MINUTE - 1500);
    await expect(limiter.acquire([ID])).resolves.toEqual({ blocked: true, retryAfterSeconds: 2 });
    clock.advance(1499);
    await expect(limiter.acquire([ID])).resolves.toEqual({ blocked: true, retryAfterSeconds: 1 });
    clock.advance(1);
    await expect(limiter.acquire([ID])).resolves.toEqual(OPEN);
  });

  it('슬라이딩 15분: 15분이 지난 실패는 세지 않는다', async () => {
    const { clock, limiter } = setup();
    await fail(limiter, [ID], 4);
    clock.advance(15 * MINUTE); // 처음 4회는 구간 밖
    await fail(limiter, [ID], 1);
    clock.advance(14 * MINUTE);
    await fail(limiter, [ID], 3); // 14분 전 1회 + 3회 = 4회
    await expect(limiter.acquire([ID])).resolves.toEqual(OPEN); // 5회째 예약 → 차단
    await expect(limiter.acquire([ID])).resolves.toMatchObject({ blocked: true });
  });

  it('여러 키가 차단이면 가장 늦게 풀리는 키의 남은 초, 차단 키가 있으면 다른 키에도 기록하지 않는다', async () => {
    const { clock, limiter } = setup();
    await fail(limiter, [ID], 5);
    clock.advance(5 * MINUTE);
    const ip2 = loginIpFailureKey('198.51.100.1');
    await fail(limiter, [ip2], 30);
    await expect(limiter.acquire([ID, ip2])).resolves.toEqual({ blocked: true, retryAfterSeconds: 900 });
    await expect(limiter.acquire([ID, IP])).resolves.toEqual({ blocked: true, retryAfterSeconds: 600 });
    expect(limiter.size).toBe(2); // IP 키는 만들어지지 않음
  });

  it('같은 키를 두 번 넘겨도 한 번만 센다 (QA W-6)', async () => {
    const { limiter } = setup();
    await fail(limiter, [ID, ID], 4);
    await expect(limiter.acquire([ID])).resolves.toEqual(OPEN);
    await expect(limiter.acquire([ID])).resolves.toMatchObject({ blocked: true });
  });

  describe('성공 처리: reset(아이디) + release(IP) (01-auth 3.1-6)', () => {
    it('아이디 기록은 지우고, IP는 이번 예약 1회만 되돌린다 (이전 실패는 유지)', async () => {
      const { limiter } = setup();
      await fail(limiter, [ID, IP], 4); // 실패 4회
      const reservation = await reserve(limiter, [ID, IP]); // 성공한 시도의 예약 (아이디 5회째 → 차단 걸림)
      await limiter.reset(ID);
      await limiter.release(IP, reservation);
      await expect(limiter.acquire([ID])).resolves.toEqual(OPEN); // 아이디 처음부터 (1회)
      await limiter.reset(ID);
      // IP: 실패 4회만 남아 있다 → 26회 더 예약하면 30번째에서 차단
      for (let i = 0; i < 25; i += 1) await limiter.acquire([loginIdFailureKey(`u${i}`), IP]);
      await expect(limiter.acquire([IP])).resolves.toEqual(OPEN);
      await expect(limiter.acquire([IP])).resolves.toMatchObject({ blocked: true });
    });

    it('IP 예약이 30번째라 차단을 걸었으면 release가 그 차단도 푼다', async () => {
      const { limiter } = setup();
      for (let i = 0; i < 29; i += 1) await limiter.acquire([loginIdFailureKey(`u${i}`), IP]);
      const reservation = await reserve(limiter, [ID, IP]); // 30번째 예약 → IP 차단
      await expect(limiter.acquire([IP])).resolves.toMatchObject({ blocked: true });
      await limiter.release(IP, reservation); // 그 시도는 성공
      await expect(limiter.acquire([IP])).resolves.toEqual(OPEN); // 다시 30번째 예약
      await expect(limiter.acquire([IP])).resolves.toMatchObject({ blocked: true });
    });

    it('다른 실패가 건 차단은 release로 풀리지 않는다', async () => {
      const { clock, limiter } = setup();
      await fail(limiter, [ID], 3);
      const reservation = await reserve(limiter, [ID]); // 성공할 시도의 예약 (4회째)
      clock.advance(1000);
      await fail(limiter, [ID], 1); // 다른 요청의 실패 (5회째 → 차단)
      await limiter.release(ID, reservation); // 더 최근 기록이 아니라 이 예약을 뺀다
      await expect(limiter.acquire([ID])).resolves.toMatchObject({ blocked: true });
    });

    it('R1-2: 같은 시각 예약 여럿 중 하나를 두 번 release해도 그 예약 하나만 되돌린다', async () => {
      const { limiter } = setup(); // 가짜 시계가 멈춰 있어 세 예약의 시각이 같다
      const [first] = await Promise.all([reserve(limiter, [IP]), reserve(limiter, [IP]), reserve(limiter, [IP])]);
      await limiter.release(IP, first!);
      await limiter.release(IP, first!);
      for (let i = 0; i < 27; i += 1) await limiter.acquire([IP]); // 남은 2 + 27 = 29
      await expect(limiter.acquire([IP])).resolves.toEqual(OPEN); // 30번째 → 차단
      await expect(limiter.acquire([IP])).resolves.toMatchObject({ blocked: true });
    });

    it('동시 성공·실패: 예약 5개 중 4개 성공을 release하면 실패 1회만 남는다', async () => {
      const { limiter } = setup();
      const reservations = await Promise.all(Array.from({ length: 5 }, () => reserve(limiter, [IP])));
      for (const reservation of reservations.slice(1)) await limiter.release(IP, reservation);
      for (let i = 0; i < 28; i += 1) await expect(limiter.acquire([IP])).resolves.toEqual(OPEN); // 1 + 28 = 29
      await expect(limiter.acquire([IP])).resolves.toEqual(OPEN); // 30번째 → 차단
      await expect(limiter.acquire([IP])).resolves.toMatchObject({ blocked: true });
    });

    it('reset은 차단도 풀고, 기록 없는 키의 release·reset은 아무 일도 없다', async () => {
      const { limiter } = setup();
      await fail(limiter, [ID], 5);
      await limiter.reset(ID);
      await expect(limiter.acquire([ID])).resolves.toEqual(OPEN);
      await limiter.reset(ID);
      await limiter.release(ID, { id: 0 });
      await limiter.release(IP, { id: 0 });
      expect(limiter.size).toBe(0);
    });
  });

  describe('메모리 상한·정리', () => {
    it('상한을 넘으면 차단 아닌 키 중 가장 오래 쓰지 않은 것부터 버린다 (조회도 사용)', async () => {
      const { limiter } = setup({ maxKeys: 3 });
      const [a, b, c, d] = ['a', 'b', 'c', 'd'].map(loginIdFailureKey);
      await fail(limiter, [b!], 1);
      await fail(limiter, [c!], 1);
      await fail(limiter, [a!], 1);
      await limiter.acquire([b!]); // b를 최근 사용으로 (2회)
      await fail(limiter, [d!], 1); // 넘침 → 가장 오래된 c 버림
      expect(limiter.size).toBe(3);
      await fail(limiter, [b!], 2); // b는 남아 있다: 4회
      await expect(limiter.acquire([b!])).resolves.toEqual(OPEN); // 5회 → 차단
      await expect(limiter.acquire([b!])).resolves.toMatchObject({ blocked: true });
    });

    it('☑️S-2: 차단된 키는 다른 키를 대량으로 만들어도 밀려나지 않는다', async () => {
      const { limiter } = setup({ maxKeys: 10 });
      await fail(limiter, [ID], 5); // 피해 아이디 차단 (가장 오래된 키)
      for (let i = 0; i < 100; i += 1) await limiter.acquire([loginIdFailureKey(`flood${i}`)]);
      expect(limiter.size).toBe(10);
      await expect(limiter.acquire([ID])).resolves.toMatchObject({ blocked: true });
    });

    it('R1-1 포화: 차단 키로 가득 차도 새 키는 버려지지 않고 한도에 닿는다 (오래된 차단 키를 대신 버림)', async () => {
      const { limiter } = setup({ maxKeys: 4 });
      const instant = (id: string): FailureKey => ({ id, policy: { limit: 1, windowMs: MINUTE, blockMs: MINUTE } });
      for (const id of ['x1', 'x2', 'x3', 'x4']) await limiter.acquire([instant(id)]); // 상한 4개 모두 차단
      const fresh = loginIpFailureKey('198.51.100.9');
      for (let i = 0; i < 5; i += 1) await expect(limiter.acquire([ID, fresh])).resolves.toEqual(OPEN);
      await expect(limiter.acquire([ID, fresh])).resolves.toMatchObject({ blocked: true });
      expect(limiter.size).toBe(4);
      await expect(limiter.acquire([instant('x3')])).resolves.toMatchObject({ blocked: true }); // 남은 차단 키는 유지
      await expect(limiter.acquire([instant('x1')])).resolves.toEqual(OPEN); // 가장 오래된 x1·x2만 버려짐
    });

    it('모든 키가 차단 중일 때만 가장 오래된 차단 키를 버린다', async () => {
      const { limiter } = setup({ maxKeys: 2 });
      // 1회에 차단되는 수치(시험용)로 키마다 바로 차단
      const instant = (id: string): FailureKey => ({ id, policy: { limit: 1, windowMs: MINUTE, blockMs: MINUTE } });
      for (const id of ['x', 'y', 'z']) await limiter.acquire([instant(id)]);
      expect(limiter.size).toBe(2);
      await expect(limiter.acquire([instant('y')])).resolves.toMatchObject({ blocked: true });
      await expect(limiter.acquire([instant('z')])).resolves.toMatchObject({ blocked: true });
      await expect(limiter.acquire([instant('x')])).resolves.toEqual(OPEN); // 가장 오래된 x가 버려졌다
    });

    it('기본 상한 1만 개를 넘지 않는다', async () => {
      const { limiter } = setup();
      for (let i = 0; i < LOGIN_FAILURE_MAX_KEYS + 50; i += 1) await limiter.acquire([loginIdFailureKey(`user${i}`)]);
      expect(limiter.size).toBe(LOGIN_FAILURE_MAX_KEYS);
    });

    it('1분마다 만료 키 정리: 차단이 끝났고 구간 안 실패가 없는 키만 지운다', async () => {
      const { clock, limiter } = setup();
      const blocked = loginIdFailureKey('blocked');
      const old = loginIdFailureKey('old');
      const recent = loginIdFailureKey('recent');
      await fail(limiter, [old], 1); // 0분
      clock.advance(10 * MINUTE);
      await fail(limiter, [blocked], 5); // 10분: 25분까지 차단
      await fail(limiter, [recent], 1); // 10분
      clock.advance(6 * MINUTE); // 16분: old 실패는 구간 밖 → 지움
      await limiter.acquire([]);
      expect(limiter.size).toBe(2);
      clock.advance(9 * MINUTE); // 25분: blocked 해제, recent는 15분 전 = 구간 밖 → 둘 다 지움
      await limiter.acquire([]);
      expect(limiter.size).toBe(0);
    });

    it('정리 주기 전·호출이 없을 때는 지우지 않는다', async () => {
      const { clock, limiter } = setup();
      await fail(limiter, [ID], 1);
      clock.advance(30 * 1000);
      await limiter.acquire([]);
      clock.advance(15 * MINUTE);
      expect(limiter.size).toBe(1);
      await limiter.acquire([]);
      expect(limiter.size).toBe(0);
    });
  });

  it('기본 시계는 단조 시계(performance.now) — 벽시계를 바꿔도 Retry-After가 15분을 넘지 않는다 (QA Y-1)', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      const limiter = new MemoryLoginFailureLimiter();
      await fail(limiter, [ID], 5);
      vi.setSystemTime(Date.now() - 60 * MINUTE);
      const result = await limiter.acquire([ID]);
      expect(result).toMatchObject({ blocked: true });
      expect((result as { retryAfterSeconds: number }).retryAfterSeconds).toBeLessThanOrEqual(900);
    } finally {
      vi.useRealTimers();
    }
  });

  it('maxKeys는 1 이상의 정수', () => {
    expect(() => new MemoryLoginFailureLimiter({ maxKeys: 0 })).toThrow(RangeError);
    expect(() => new MemoryLoginFailureLimiter({ maxKeys: 1.5 })).toThrow(RangeError);
  });

  it('키(아이디)·카운터 상태가 inspect·JSON에 나오지 않는다', async () => {
    const { limiter } = setup();
    await fail(limiter, [ID, IP], 2);
    const shown = inspect(limiter, { showHidden: true, depth: 10 }) + JSON.stringify(limiter);
    expect(shown).not.toContain('daon_chief');
    expect(shown).not.toContain('203.0.113.7');
  });
});
