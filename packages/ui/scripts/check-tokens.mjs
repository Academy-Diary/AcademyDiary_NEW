#!/usr/bin/env node
// 토큰 검사 (의존성 없음, Node만). docs/frontend/plans/0-5-app-skeleton.md 11장, QA B-5.
//
// 검사 항목 (토큰 정의 파일 tokens*.css 밖의 CSS):
//   1. var(--이름)이 디자인 토큰이나 같은 파일 안에서 정의한 사용자 정의 속성인지 (오타)
//   2. 원시 색 토큰(--brand-600, --neutral-100 …) 직접 참조 금지 — 의미 토큰(3.2·3.3)만 (design-system 3장)
//   3. 색 값 직접 쓰기 금지 — #hex, rgb()/rgba()/hsl()/hsla()
//   4. px 값 금지 — 간격·크기는 토큰(rem)으로. 허용: 1px(테두리·구분선·화면 밖 글자), -1px, 0px
// 토큰 파일 자체 검사:
//   5. tokens-web.css와 tokens-mobile.css의 이름 목록이 같은지 (한쪽만 정의하면 다른 앱에서 미정의)
//
// 문자열('…', "…")과 주석 안의 내용은 검사하지 않는다. 여러 줄에 걸친 var( … )도 잡는다.
// 한계: 선택자 단위 스코프는 보지 않는다(같은 파일 어딘가에서 정의하면 통과), TSX 인라인 style은 검사하지 않는다.
//
// 사용: academy-check-tokens <폴더 또는 파일>...   (예: academy-check-tokens src)
// 위반이 있으면 종료 코드 1.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { extname, join, relative, resolve } from 'node:path';

const TOKEN_DIR = join(import.meta.dirname, '..', 'src', 'styles');
const COMMON_FILE = 'tokens.css';
const PRODUCT_FILES = ['tokens-web.css', 'tokens-mobile.css'];
const TOKEN_FILE_PATHS = new Set([COMMON_FILE, ...PRODUCT_FILES].map((f) => join(TOKEN_DIR, f)));

// 라이브러리가 런타임에 넣어 주는 변수 (React Aria Components)
const EXTERNAL_VARS = new Set([
  '--trigger-width',
  '--trigger-anchor-point',
  '--visual-viewport-width',
  '--visual-viewport-height',
  '--page-height',
  '--page-width',
]);

const RAW_PALETTE_RE = /^--(brand|neutral|success|warning|danger|info)-\d+$/;
const ALLOWED_PX = new Set(['0px', '1px', '-1px']);

const DEFINE_RE = /(--[A-Za-z0-9_-]+)\s*:/g;
const USE_RE = /var\(\s*(--[A-Za-z0-9_-]+)/g;
const HEX_RE = /#[0-9a-fA-F]{3,8}\b/g;
const COLOR_FN_RE = /\b(?:rgba?|hsla?)\(/g;
const PX_RE = /-?\b\d*\.?\d+px\b/g;

/** 주석·문자열 내용을 공백으로 지운다 (줄바꿈은 남겨 줄 번호 유지) */
function blankCommentsAndStrings(css) {
  const blank = (m) => m.replace(/[^\n]/g, ' ');
  return css
    .replace(/\/\*[\s\S]*?\*\//g, blank)
    .replace(
      /'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"/g,
      (m) => m[0] + blank(m.slice(1, -1)) + m[0],
    );
}

function lineOf(text, index) {
  let line = 1;
  for (let i = 0; i < index; i += 1) if (text.charCodeAt(i) === 10) line += 1;
  return line;
}

function collectDefinitions(css) {
  const names = new Set();
  for (const m of blankCommentsAndStrings(css).matchAll(DEFINE_RE)) names.add(m[1]);
  return names;
}

function listCssFiles(target) {
  const st = statSync(target);
  if (st.isFile()) return extname(target) === '.css' ? [target] : [];
  const out = [];
  for (const entry of readdirSync(target)) {
    if (entry === 'node_modules' || entry === 'dist') continue;
    out.push(...listCssFiles(join(target, entry)));
  }
  return out;
}

const problems = [];
const report = (file, text, index, message) =>
  problems.push(`${relative(process.cwd(), file)}:${lineOf(text, index)}  ${message}`);

// ---- 토큰 이름 모으기 + 5. 제품 파일 이름 목록 비교
const read = (f) => readFileSync(join(TOKEN_DIR, f), 'utf8');
const tokenNames = collectDefinitions(read(COMMON_FILE));
const productSets = PRODUCT_FILES.map((f) => collectDefinitions(read(f)));
for (const set of productSets) for (const name of set) tokenNames.add(name);
const [webSet, mobileSet] = productSets;
for (const name of webSet) {
  if (!mobileSet.has(name))
    problems.push(`tokens-mobile.css  ${name}이(가) 없음 (tokens-web.css에만 정의)`);
}
for (const name of mobileSet) {
  if (!webSet.has(name))
    problems.push(`tokens-web.css  ${name}이(가) 없음 (tokens-mobile.css에만 정의)`);
}

const targets = process.argv.slice(2);
if (targets.length === 0) {
  console.error('사용법: academy-check-tokens <폴더 또는 파일>...');
  process.exit(2);
}

let fileCount = 0;
for (const target of targets) {
  for (const file of listCssFiles(resolve(target))) {
    fileCount += 1;
    const isTokenFile = TOKEN_FILE_PATHS.has(file);
    const text = blankCommentsAndStrings(readFileSync(file, 'utf8'));
    const local = collectDefinitions(text);

    // 1·2. 변수 참조
    for (const m of text.matchAll(USE_RE)) {
      const name = m[1];
      const known = tokenNames.has(name) || local.has(name) || EXTERNAL_VARS.has(name);
      if (!known) report(file, text, m.index, `정의되지 않은 변수 ${name}`);
      else if (!isTokenFile && RAW_PALETTE_RE.test(name)) {
        report(
          file,
          text,
          m.index,
          `원시 색 토큰 직접 참조 ${name} — 의미 토큰(--color-*)을 쓰세요`,
        );
      }
    }
    if (isTokenFile) continue;

    // 3. 색 값
    for (const m of text.matchAll(HEX_RE)) report(file, text, m.index, `색 값 직접 사용 ${m[0]}`);
    for (const m of text.matchAll(COLOR_FN_RE))
      report(file, text, m.index, `색 함수 직접 사용 ${m[0]}…)`);
    // 4. px
    for (const m of text.matchAll(PX_RE)) {
      if (!ALLOWED_PX.has(m[0]))
        report(file, text, m.index, `px 값 ${m[0]} — 토큰(rem)을 쓰세요 (허용: 1px·-1px·0px)`);
    }
  }
}

if (problems.length > 0) {
  console.error(`토큰 검사 실패 (${problems.length}건):`);
  for (const p of problems) console.error(`  ${p}`);
  process.exit(1);
}
console.log(`토큰 검사 통과 (CSS ${fileCount}개, 토큰 ${tokenNames.size}개)`);
