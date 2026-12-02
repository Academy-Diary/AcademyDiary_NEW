import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const loadLocalEnv = vi.hoisted(() => vi.fn());
vi.mock('./db/env.js', () => ({ loadLocalEnv }));

describe('load-env (QA N5 — 다른 모듈보다 먼저 .env 로드)', () => {
  it('import만 해도 loadLocalEnv()를 한 번 실행한다', async () => {
    await import('./load-env.js');
    expect(loadLocalEnv).toHaveBeenCalledTimes(1);
  });

  it('main.ts의 첫 import가 ./load-env.js다 (ESM import 끌어올림 때문에 순서가 곧 실행 순서)', () => {
    const source = readFileSync(resolve(import.meta.dirname, 'main.ts'), 'utf8');
    expect(runtimeImports(source)[0]).toBe('./load-env.js');
    // main.ts 본문에서 다시 부르지 않는다 (늦은 로드 재발 방지)
    expect(stripComments(source)).not.toMatch(/loadLocalEnv\s*\(/);
  });

  it('import 추출: 주석 안의 import와 import type(런타임에 평가되지 않음)은 제외한다', () => {
    const source = [
      '/* import x from "./in-block-comment.js"; */',
      '// import "./in-line-comment.js";',
      "import type { A } from './types-only.js';",
      "import './load-env.js';",
      '',
      "import { NestFactory } from '@nestjs/core';",
      "import {\n  type B,\n  C,\n} from './multi-line.js';",
    ].join('\n');
    expect(runtimeImports(source)).toEqual(['./load-env.js', '@nestjs/core', './multi-line.js']);
  });
});

/** 블록·줄 주석 제거 (문자열 안의 // 는 main.ts에 없다는 전제의 단순 처리) */
function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
}

/** 런타임에 평가되는 정적 import의 모듈 경로를 순서대로 (`import type`은 제외) */
function runtimeImports(source: string): string[] {
  return [...stripComments(source).matchAll(/^import\s+(type\s+)?(?:[^'"]*?\sfrom\s+)?['"]([^'"]+)['"]/gm)]
    .filter((m) => !m[1])
    .map((m) => m[2]!);
}
