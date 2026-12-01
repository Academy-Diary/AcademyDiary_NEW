/**
 * 도메인 ENUM은 DB ENUM DDL과 값·순서가 같아야 한다(DBA 제안서 8장).
 * 순서가 바뀌거나 값이 지워지면 마이그레이션이 깨지므로 값 목록을 그대로 고정한다(끝에 추가할 때만 이 테스트를 갱신).
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';

import * as domain from '../src/domain/index.js';
import {
  AcademyStatus,
  AuthProduct,
  MemberRole,
  MemberStatus,
  RefreshTransport,
  SessionRevokeReason,
  SystemRole,
  UserStatus,
} from '../src/domain/index.js';

describe('domain ENUM 값·순서 (DDL 기준)', () => {
  it.each([
    ['UserStatus', UserStatus, ['PENDING_CONSENT', 'ACTIVE', 'WITHDRAWN']],
    ['SystemRole', SystemRole, ['USER', 'ADMIN']],
    ['AcademyStatus', AcademyStatus, ['PENDING', 'APPROVED', 'REJECTED', 'SUSPENDED']],
    ['MemberRole', MemberRole, ['CHIEF', 'TEACHER', 'PARENT', 'STUDENT']],
    ['MemberStatus', MemberStatus, ['PENDING', 'ACTIVE', 'REJECTED', 'LEFT']],
    ['AuthProduct', AuthProduct, ['WEB', 'MOBILE']],
    ['RefreshTransport', RefreshTransport, ['COOKIE', 'BODY']],
    [
      'SessionRevokeReason',
      SessionRevokeReason,
      [
        'LOGOUT',
        'PASSWORD_CHANGED',
        'PASSWORD_RESET',
        'PASSWORD_RESET_BY_CHIEF',
        'PASSWORD_RESET_BY_PARENT',
        'REFRESH_REUSED',
        'WITHDRAWN',
      ],
    ],
  ] as const)('%s', (_name, constant, expected) => {
    expect(Object.values(constant)).toEqual(expected);
    // 키와 값이 같아야 한다 (DB 값 = 상수 이름)
    for (const [key, value] of Object.entries(constant)) {
      expect(value).toBe(key);
    }
  });

  it('domain 진입점은 zod 스키마를 내보내지 않는다', () => {
    for (const value of Object.values(domain)) {
      expect(typeof value === 'object' && value !== null && '_zod' in value).toBe(false);
    }
  });

  it('domain 폴더(하위 폴더 포함)의 소스는 같은 폴더 안의 상대 경로만 import한다', () => {
    // 패키지 import(zod 등)·부수효과 import·동적 import·domain 밖 상대 경로(간접 import)를 모두 막는다
    const files = listFiles(DOMAIN_SRC).filter((file) => file.endsWith('.ts'));
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) {
      const specifiers = importSpecifiers(readFileSync(file, 'utf8'));
      for (const specifier of specifiers) {
        expect(specifier.startsWith('./'), `${relative(DOMAIN_SRC, file)}: ${specifier}`).toBe(true);
      }
    }
  });

  it.each(['import', 'require'] as const)(
    '빌드된 dist/domain을 %s로 로드해도 zod가 함께 로드되지 않는다 (drizzle-kit은 CJS로 읽음)',
    (mode) => {
      const entry = resolve(PACKAGE_ROOT, 'dist/domain/index.js');
      expect(existsSync(entry), '먼저 `pnpm --filter @academy/shared build`').toBe(true);
      const loaded = loadedUrls(entry, mode);
      // 로드 자체가 됐는지 확인 (훅이 동작하지 않으면 빈 목록이 되어 검사가 무의미해짐)
      expect(loaded.some((url) => url.endsWith('/dist/domain/role.js'))).toBe(true);
      expect(loaded.filter((url) => /[\\/]zod[\\/]|^zod$/.test(url))).toEqual([]);
    },
  );

  it('대조군: 루트 진입점(dist/index.js)은 zod를 로드한다 (위 검사가 zod를 감지할 수 있음을 보장)', () => {
    const loaded = loadedUrls(resolve(PACKAGE_ROOT, 'dist/index.js'), 'import');
    expect(loaded.some((url) => /[\\/]zod[\\/]/.test(url))).toBe(true);
  });
});

const PACKAGE_ROOT = resolve(import.meta.dirname, '..');
const DOMAIN_SRC = resolve(PACKAGE_ROOT, 'src/domain');

/** 폴더를 재귀로 돌며 파일 경로 목록 */
function listFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = resolve(dir, entry.name);
    return entry.isDirectory() ? listFiles(path) : [path];
  });
}

/** `import … from 'x'`, `export … from 'x'`, `import 'x'`, `import('x')`, `require('x')`의 x 목록 */
function importSpecifiers(source: string): string[] {
  const patterns = [
    /\b(?:import|export)\s[^'";]*?\bfrom\s*['"]([^'"]+)['"]/g,
    /\bimport\s*['"]([^'"]+)['"]/g,
    /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
    /\brequire\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
  ];
  return patterns.flatMap((pattern) => [...source.matchAll(pattern)].map((match) => match[1] ?? ''));
}

/**
 * 별도 Node 프로세스에서 모듈을 로드하고, 그동안 해석된 모든 모듈 URL을 돌려준다.
 * Node 동기 모듈 훅(`module.registerHooks`)은 import와 require 모두에 적용된다.
 */
function loadedUrls(entry: string, mode: 'import' | 'require'): string[] {
  const script = `
    import { registerHooks, createRequire } from 'node:module';
    const urls = [];
    registerHooks({ resolve(specifier, context, next) { const result = next(specifier, context); urls.push(result.url); return result; } });
    const entry = process.env.ENTRY_PATH;
    if (process.env.LOAD_MODE === 'require') createRequire(import.meta.url)(entry);
    else await import(process.env.ENTRY_URL);
    process.stdout.write(JSON.stringify(urls));
  `;
  const output = execFileSync(process.execPath, ['--input-type=module', '-e', script], {
    env: { ...process.env, ENTRY_PATH: entry, ENTRY_URL: pathToFileURL(entry).href, LOAD_MODE: mode },
    encoding: 'utf8',
  });
  return JSON.parse(output) as string[];
}
