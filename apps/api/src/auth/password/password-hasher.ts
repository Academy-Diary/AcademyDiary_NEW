/**
 * 비밀번호 해시 — Node 내장 `crypto.argon2`(argon2id), PHC 문자열 형식 (decisions/auth.md 3.4, 01-auth 3.1).
 *
 * - 운영 파라미터: OWASP 최소 권장 m=19456 KiB(19 MiB)·t=2·p=1, salt 16바이트·해시 32바이트.
 * - 저장 형식: `$argon2id$v=19$m=19456,t=2,p=1$<salt>$<hash>` (base64, 패딩 없음) — `user.password_hash` VARCHAR(255)에 충분.
 *   파라미터가 문자열에 들어 있어 나중에 올려도 `needsRehash()`로 로그인 때 교체한다.
 * - 비밀번호는 정규화(NFKC·trim)하지 않는다 — 형식 규칙이 ASCII 출력 문자만 허용(01-auth 7장).
 * - 이 파일은 Nest를 import하지 않는다: 시드 스크립트(D2, DBA)가 `hashPassword()`를 그대로 import한다.
 * - 오류 메시지에 비밀번호·해시 문자열을 넣지 않는다.
 */
// `argon2`는 이름 import하지 않는다: 없는 Node 빌드에서 모듈 연결 단계 SyntaxError가 나 `assertArgon2Available()`이 안내할 수 없게 된다
import * as crypto from 'node:crypto';
import { type Argon2Parameters, randomBytes, timingSafeEqual } from 'node:crypto';

export interface Argon2idParams {
  /** 메모리 비용 (KiB) */
  memoryKiB: number;
  /** 반복 횟수 */
  passes: number;
  /** 병렬도 */
  parallelism: number;
}

/** 운영 파라미터 (OWASP 최소 권장, decisions/auth.md). 바꾸면 기존 해시는 다음 로그인 때 `needsRehash()`로 교체된다 */
export const PASSWORD_HASH_PARAMS: Readonly<Argon2idParams> = Object.freeze({ memoryKiB: 19_456, passes: 2, parallelism: 1 });

export const PASSWORD_SALT_BYTES = 16;
export const PASSWORD_HASH_BYTES = 32;
/** 해시·검증에 받는 비밀번호 최대 길이 (로그인 입력 상한과 같음 — 01-auth 3.1, shared `PASSWORD_INPUT_MAX_LENGTH`) */
export const PASSWORD_MAX_LENGTH = 128;

const ARGON2_VERSION = 19;

/**
 * 저장된 해시에서 받아들이는 파라미터 범위. 손상·조작된 해시가 큰 메모리·반복을 요구해 서버를 멈추지 않게 상한을 둔다.
 * (상한 m=256 MiB·t=10·p=4 — 운영 값을 올리더라도 이 안에서)
 */
const STORED_LIMITS = {
  memoryKiB: { max: 262_144 },
  passes: { min: 1, max: 10 },
  parallelism: { min: 1, max: 4 },
  saltBytes: { min: 8, max: 64 },
  hashBytes: { min: 16, max: 64 },
} as const;

/** 저장된 해시 문자열 형식이 틀림 (값은 메시지에 넣지 않는다). 데이터 손상이므로 401이 아니라 500으로 드러나게 던진다 */
export class PasswordHashFormatError extends Error {
  override readonly name = 'PasswordHashFormatError';
  constructor() {
    super('저장된 비밀번호 해시 형식이 올바르지 않습니다');
  }
}

interface ParsedHash {
  params: Argon2idParams;
  salt: Buffer;
  hash: Buffer;
}

/** `crypto.argon2`가 있는 Node인지 (Node 24.7+, OpenSSL 3.2+ — 시스템 OpenSSL로 빌드한 배포판 Node에는 없을 수 있음) */
export function isArgon2Available(): boolean {
  return typeof (crypto as { argon2?: unknown }).argon2 === 'function';
}

/** 기동 시 확인 (`main.ts`). 없으면 오류로 기동을 멈춘다 (decisions/auth.md 3.4) */
export function assertArgon2Available(): void {
  if (!isArgon2Available()) {
    throw new Error('이 Node.js 빌드에는 crypto.argon2가 없습니다 (Node 24.7 이상 · OpenSSL 3.2 이상 공식 빌드 필요)');
  }
}

function assertParams(params: Argon2idParams): void {
  const { memoryKiB, passes, parallelism } = params;
  const ok =
    Number.isInteger(memoryKiB) &&
    Number.isInteger(passes) &&
    Number.isInteger(parallelism) &&
    parallelism >= STORED_LIMITS.parallelism.min &&
    parallelism <= STORED_LIMITS.parallelism.max &&
    passes >= STORED_LIMITS.passes.min &&
    passes <= STORED_LIMITS.passes.max &&
    memoryKiB >= 8 * parallelism &&
    memoryKiB <= STORED_LIMITS.memoryKiB.max;
  if (!ok) {
    throw new RangeError('argon2id 파라미터가 허용 범위를 벗어났습니다');
  }
}

function derive(password: string, salt: Buffer, params: Argon2idParams, tagLength: number): Promise<Buffer> {
  const parameters: Argon2Parameters = {
    message: Buffer.from(password, 'utf8'),
    nonce: salt,
    parallelism: params.parallelism,
    tagLength,
    memory: params.memoryKiB,
    passes: params.passes,
  };
  return new Promise((resolve, reject) => {
    crypto.argon2('argon2id', parameters, (error, derivedKey) => (error ? reject(error) : resolve(derivedKey)));
  });
}

/** PHC base64: 표준 알파벳, 패딩 없음 */
const toB64 = (buffer: Buffer) => buffer.toString('base64').replace(/=+$/, '');

function fromB64(value: string): Buffer | null {
  if (!/^[A-Za-z0-9+/]+$/.test(value)) return null;
  const buffer = Buffer.from(value, 'base64');
  // 정규형만 받는다 (남는 비트가 있는 등 다시 인코딩했을 때 달라지는 값 거부)
  return toB64(buffer) === value ? buffer : null;
}

function formatHash(params: Argon2idParams, salt: Buffer, hash: Buffer): string {
  return `$argon2id$v=${ARGON2_VERSION}$m=${params.memoryKiB},t=${params.passes},p=${params.parallelism}$${toB64(salt)}$${toB64(hash)}`;
}

// 버전은 `v=19`만(앞자리 0 등 다른 표기 거부 — m·t·p와 같은 규칙, QA I-2)
const PHC_PATTERN = /^\$argon2id\$v=([1-9][0-9]*)\$m=([1-9][0-9]{0,9}),t=([1-9][0-9]{0,9}),p=([1-9][0-9]{0,9})\$([^$]+)\$([^$]+)$/;

function parseHash(stored: string): ParsedHash {
  const match = typeof stored === 'string' ? PHC_PATTERN.exec(stored) : null;
  if (!match || Number(match[1]) !== ARGON2_VERSION) {
    throw new PasswordHashFormatError();
  }
  const params = { memoryKiB: Number(match[2]), passes: Number(match[3]), parallelism: Number(match[4]) };
  const salt = fromB64(match[5]!);
  const hash = fromB64(match[6]!);
  try {
    assertParams(params);
  } catch {
    throw new PasswordHashFormatError();
  }
  if (
    !salt ||
    !hash ||
    salt.length < STORED_LIMITS.saltBytes.min ||
    salt.length > STORED_LIMITS.saltBytes.max ||
    hash.length < STORED_LIMITS.hashBytes.min ||
    hash.length > STORED_LIMITS.hashBytes.max
  ) {
    throw new PasswordHashFormatError();
  }
  return { params, salt, hash };
}

function assertPasswordInput(password: string): void {
  if (typeof password !== 'string' || password.length === 0 || password.length > PASSWORD_MAX_LENGTH) {
    throw new RangeError(`비밀번호는 1~${PASSWORD_MAX_LENGTH}자여야 합니다`);
  }
}

/**
 * 비밀번호 해시·검증. 운영은 기본 파라미터, 단위 테스트는 작은 파라미터를 넣어 빠르게 돌린다(계획 9장).
 * Nest 프로바이더 등록은 이 클래스를 쓰는 첫 모듈(A5·A6 `AuthModule`)에서 `useValue: new PasswordHasher()`로 한다.
 */
export class PasswordHasher {
  readonly params: Readonly<Argon2idParams>;
  private dummyHash: Promise<string> | undefined;

  constructor(params: Argon2idParams = PASSWORD_HASH_PARAMS) {
    assertParams(params);
    this.params = Object.freeze({ ...params });
  }

  /** 새 해시 (salt 16바이트 무작위). 비밀번호 형식 검사는 호출 전에 shared 스키마가 한다 — 여기서는 길이(1~128자)만 */
  async hash(password: string): Promise<string> {
    assertPasswordInput(password);
    const salt = randomBytes(PASSWORD_SALT_BYTES);
    const hash = await derive(password, salt, this.params, PASSWORD_HASH_BYTES);
    return formatHash(this.params, salt, hash);
  }

  /**
   * 저장된 해시와 비교 (`timingSafeEqual`). 저장된 해시의 파라미터로 계산하므로 운영 값이 바뀌어도 예전 해시를 검증할 수 있다.
   * 길이 초과 입력은 계산 없이 false가 아니라, 응답 시간이 같도록 계산한 뒤 false. 저장된 해시 형식이 틀리면 `PasswordHashFormatError`.
   */
  async verify(password: string, stored: string): Promise<boolean> {
    const parsed = parseHash(stored);
    const tooLong = typeof password !== 'string' || password.length === 0 || password.length > PASSWORD_MAX_LENGTH;
    const candidate = await derive(tooLong ? '' : password, parsed.salt, parsed.params, parsed.hash.length);
    return timingSafeEqual(candidate, parsed.hash) && !tooLong;
  }

  /**
   * 없는 사용자 로그인 시도용: 같은 파라미터의 더미 해시로 한 번 검증하고 **항상 false** (응답 시간으로 계정 존재를 알 수 없게, 01-auth 3.1-4).
   * 더미 해시는 `warmUp()`으로 미리 만들어 둔다(첫 호출만 해시 계산이 더해져 느려지지 않게 — QA Y-2). 예열 전이면 여기서 만든다.
   */
  async verifyDummy(password: string): Promise<false> {
    await this.verify(password, await this.loadDummyHash());
    return false;
  }

  /**
   * 더미 해시를 미리 만든다. 이 인스턴스를 프로바이더로 등록하는 모듈(A6 `AuthModule`)이 `onModuleInit`에서 await한다.
   * 여러 번 불러도 한 번만 만든다. 만들기에 실패하면 캐시를 비워 다음 호출이 다시 시도한다(실패한 Promise를 계속 쓰지 않게).
   */
  async warmUp(): Promise<void> {
    await this.loadDummyHash();
  }

  private loadDummyHash(): Promise<string> {
    this.dummyHash ??= this.hash(randomBytes(24).toString('base64url')).catch((error: unknown) => {
      this.dummyHash = undefined;
      throw error;
    });
    return this.dummyHash;
  }

  /**
   * 저장된 해시를 지금 파라미터로 다시 만들어야 하면 true — 로그인 성공 직후 재해시 판단 (01-auth 3.1-6). 형식이 틀리면 `PasswordHashFormatError`.
   * 메모리·반복·salt·해시 길이는 약할 때만, 병렬도는 다르면 true(운영 값을 바꾸면 그 값으로 맞춘다 — QA Y-3)
   */
  needsRehash(stored: string): boolean {
    const { params, salt, hash } = parseHash(stored);
    return (
      params.memoryKiB < this.params.memoryKiB ||
      params.passes < this.params.passes ||
      params.parallelism !== this.params.parallelism ||
      salt.length < PASSWORD_SALT_BYTES ||
      hash.length < PASSWORD_HASH_BYTES
    );
  }
}

const defaultHasher = new PasswordHasher();

/** 운영 파라미터로 해시 — **시드(D2)가 import하는 함수**. `hashPassword(plain): Promise<string>` (PHC 문자열) */
export function hashPassword(password: string): Promise<string> {
  return defaultHasher.hash(password);
}
