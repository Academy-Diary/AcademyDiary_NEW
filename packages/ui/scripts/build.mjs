// @academy/ui 빌드: tsc로 JS·타입 선언을 만든 뒤 src의 CSS 파일을 같은 경로로 dist에 복사한다.
// (frontend-stack Q4 결정 "tsc + CSS 복사", 앱은 dist를 소비한다)
// --watch: tsc --watch와 CSS 변경 감시를 함께 실행한다. Ctrl+C·종료 신호에 둘 다 정리한다.
import { spawn } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, rmSync, statSync, watch } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, sep } from 'node:path';

const root = join(import.meta.dirname, '..');
const src = join(root, 'src');
const dist = join(root, 'dist');
const isWatch = process.argv.includes('--watch');
const require = createRequire(import.meta.url);
const tscBin = join(dirname(require.resolve('typescript/package.json')), 'bin', 'tsc');

/** 처음 한 번 전체 복사 (dist는 시작할 때 비운다) */
function copyCss() {
  cpSync(src, dist, {
    recursive: true,
    // 폴더는 따라 들어가고, 파일은 .css만 복사한다 (테스트 도우미 폴더 제외)
    filter: (from) =>
      from !== join(src, 'test') && (from.endsWith('.css') || statSync(from).isDirectory()),
  });
  // 글꼴 라이선스(OFL 1.1)를 배포물에 함께 둔다 (design-system 4.1)
  cpSync(join(root, 'LICENSE-Pretendard.txt'), join(dist, 'LICENSE-Pretendard.txt'));
}

/**
 * 감시 중 바뀐 CSS 하나만 반영한다: 원본이 있으면 그 파일만 복사, 원본이 지워졌으면 dist에서도 지운다.
 * (dist 전체를 지웠다 다시 쓰면 그 사이 앱 개발 서버가 빈 CSS를 읽을 수 있다 — QA R1-A)
 */
function syncCssFile(relPath) {
  if (relPath === 'test' || relPath.startsWith(`test${sep}`)) return 'skip';
  const from = join(src, relPath);
  const to = join(dist, relPath);
  if (existsSync(from)) {
    mkdirSync(dirname(to), { recursive: true });
    cpSync(from, to);
    return 'copy';
  }
  rmSync(to, { force: true });
  return 'remove';
}

function runTsc(extraArgs) {
  const child = spawn(process.execPath, [tscBin, '-p', join(root, 'tsconfig.json'), ...extraArgs], {
    stdio: 'inherit',
  });
  child.on('error', (error) => {
    console.error(`[ui] tsc를 실행하지 못했어요: ${error.message}`);
    process.exit(1);
  });
  return child;
}

rmSync(dist, { recursive: true, force: true });

if (isWatch) {
  copyCss();
  const child = runTsc(['--watch', '--preserveWatchOutput']);
  let timer;
  const changed = new Set();
  const watcher = watch(src, { recursive: true }, (_event, file) => {
    if (!file?.endsWith('.css')) return;
    changed.add(file);
    clearTimeout(timer);
    timer = setTimeout(() => {
      const files = [...changed];
      changed.clear();
      for (const rel of files) {
        try {
          const result = syncCssFile(rel);
          if (result === 'copy') console.log(`[ui] CSS 복사: ${rel}`);
          else if (result === 'remove') console.log(`[ui] CSS 삭제: ${rel}`);
        } catch (error) {
          console.error(`[ui] CSS 반영 실패 (${rel}): ${error.message}`);
        }
      }
    }, 50);
  });

  const shutdown = (code) => {
    clearTimeout(timer);
    watcher.close();
    if (child.exitCode === null) child.kill('SIGTERM');
    process.exit(code);
  };
  process.on('SIGINT', () => shutdown(130));
  process.on('SIGTERM', () => shutdown(143));
  // tsc가 먼저 끝나면 감시도 함께 끝낸다
  child.on('exit', (code) => shutdown(code ?? 1));
} else {
  const child = runTsc([]);
  child.on('exit', (code) => {
    if (code !== 0) process.exit(code ?? 1);
    copyCss();
  });
}
