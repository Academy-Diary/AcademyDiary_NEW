import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  assertSafeTestDatabaseUrl,
  countJournalEntries,
  DEADLOCK_PROBE_TABLE_PREFIX,
  deadlockProbeLikePattern,
  deadlockProbeTableName,
  isDeadlockProbeTable,
} from './test-database-url.js';

describe('assertSafeTestDatabaseUrl', () => {
  it.each([
    'mysql://u:p@127.0.0.1:3307/academy_test',
    'mysql://u:p@localhost:3306/academy_test',
    'mysql://u:p@[::1]:3306/x_test',
  ])('로컬 호스트 + _test 이름은 통과: %s', (url) => {
    expect(() => assertSafeTestDatabaseUrl(url, {})).not.toThrow();
  });

  it.each([
    'mysql://u:p@127.0.0.1:3306/academy_dev',
    'mysql://u:p@127.0.0.1:3306/_test',
    'mysql://u:p@127.0.0.1:3306/',
    'mysql://u:p@127.0.0.1:3306/academy_dev?database=academy_test',
  ])('DB 이름이 <이름>_test가 아니면 거부: %s', (url) => {
    expect(() => assertSafeTestDatabaseUrl(url, { ALLOW_REMOTE_TEST_DB: 'true' })).toThrow('_test');
  });

  it('원격 호스트는 ALLOW_REMOTE_TEST_DB=true일 때만 허용', () => {
    const url = 'mysql://u:p@db.example.com:3306/academy_test';
    expect(() => assertSafeTestDatabaseUrl(url, {})).toThrow('로컬 호스트');
    expect(() => assertSafeTestDatabaseUrl(url, { ALLOW_REMOTE_TEST_DB: '1' })).toThrow('로컬 호스트');
    expect(() => assertSafeTestDatabaseUrl(url, { ALLOW_REMOTE_TEST_DB: 'true' })).not.toThrow();
  });

  it('URL 형식 오류는 원문(비밀번호)을 메시지에 넣지 않는다', () => {
    expect(() => assertSafeTestDatabaseUrl('not a url secret-pw', {})).toThrow(
      expect.objectContaining({ message: expect.not.stringContaining('secret-pw') }),
    );
  });
});

describe('countJournalEntries', () => {
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'journal-'));
  });
  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it('폴더가 없거나 journal이 없으면 0', () => {
    expect(countJournalEntries(join(dir, 'missing'))).toBe(0);
    expect(countJournalEntries(dir)).toBe(0);
  });

  it('journal 항목 수를 센다 (빈 entries면 0)', () => {
    mkdirSync(join(dir, 'meta'));
    writeFileSync(join(dir, 'meta/_journal.json'), JSON.stringify({ entries: [] }));
    expect(countJournalEntries(dir)).toBe(0);
    writeFileSync(join(dir, 'meta/_journal.json'), JSON.stringify({ entries: [{}, {}] }));
    expect(countJournalEntries(dir)).toBe(2);
  });
});

describe('교착 probe 테이블 이름', () => {
  it('spec이 만드는 이름은 접두사로 시작하고 정리 대상 형식과 맞는다', () => {
    const name = deadlockProbeTableName(1234, 1_764_547_200_000);
    expect(name).toBe(`${DEADLOCK_PROBE_TABLE_PREFIX}1234_1764547200000`);
    expect(isDeadlockProbeTable(name)).toBe(true);
    expect(isDeadlockProbeTable(deadlockProbeTableName())).toBe(true);
  });

  it('LIKE 패턴은 접두사의 _를 이스케이프한다 (ESCAPE \'!\')', () => {
    expect(deadlockProbeLikePattern()).toBe('e2e!_deadlock!_probe!_%');
  });

  it.each([
    'e2e_deadlock_probe_',
    'e2e_deadlock_probe_1',
    'e2e_deadlock_probe_1_2_x',
    'e2eXdeadlockXprobeX1_2', // LIKE에서 _를 이스케이프하지 않으면 걸릴 이름
    'user',
    '__drizzle_migrations',
    'x_e2e_deadlock_probe_1_2',
  ])('형식이 다른 테이블은 정리 대상이 아니다: %s', (name) => {
    expect(isDeadlockProbeTable(name)).toBe(false);
  });
});
