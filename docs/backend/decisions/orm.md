# ORM 선정 — 후보 비교와 추천

> 문서 상태: 초안 · 담당: backend · 검토: dba(예정)

> 조사일: 2026-11-30. 버전·날짜는 npm 레지스트리(`registry.npmjs.org`)와 각 프로젝트 릴리스 페이지에서 조사일 기준으로 확인했다.
> 표기: **[확인]** = 근거 링크로 확인 · **[코드 확인]** = 배포된 패키지 파일을 직접 열어 확인 · **[미확인]** = 기억이나 추론에 근거하며 검증 필요
> 이 문서는 추천일 뿐 **확정이 아니다.** DBA 검토 후 사용자가 결정한다.

---

## 0. 요약

| 순위 | 후보 | 한 줄 평가 |
|---|---|---|
| **1순위 추천** | **Drizzle ORM** (`0.45.x` 안정판, 관계형 쿼리 API `db.query` 미사용 조건) | NestJS 공식 패키지, SQL에 가까운 타입 안전 쿼리(`FOR UPDATE`·조인·GROUP BY 모두 타입 지원), DBA가 그대로 검토할 수 있는 SQL 마이그레이션 파일. 단, **MariaDB를 공식 지원하지 않으므로** PoC로 확인해야 함 |
| **2순위 대안** | **TypeORM** `1.1.x` | NestJS 공식 패키지, `type: "mariadb"` 공식 지원, 비관적 잠금 API, up/down 마이그레이션. 단, **타입 안정성이 가장 약함** (QueryBuilder 결과·raw 집계가 타입 없이 반환됨) |
| 비추천(현 시점) | Prisma `7.10.x` | 스키마 가독성과 클라이언트 타입은 가장 좋지만, **Prisma 8(구조 전면 변경)로 넘어가는 중**이고 8의 MariaDB 지원은 2026-10~11월에야 들어감. 행 잠금 API 없음, CHECK를 스키마에 못 씀, NestJS 공식 패키지 없음, MariaDB 어댑터 미해결 버그 |
| 참고 후보(추가) | MikroORM `7.2.x` | 전용 `@mikro-orm/mariadb` 드라이버가 있어 추가 검토. 그러나 NestJS 공식 패키지가 아니며 Unit of Work 패턴 학습 비용이 크고 이 규모에서 이점이 적음 |

**최종 결정 전 PoC(1~2일)를 권장한다** — 1순위(Drizzle)를 Docker MariaDB에서 대표 테이블 몇 개로 검증한 뒤 확정하는 것이 안전하다. 실패하면 2순위(TypeORM)로 간다. (§7 사용자 결정 사항 Q1)

---

## 1. 후보 버전과 활발도 (조사일 기준)

| 항목 | Prisma | Drizzle ORM | TypeORM | (참고) MikroORM |
|---|---|---|---|---|
| 최신 안정판 | `@prisma/client` **7.10.1** (2026-10-15) | `drizzle-orm` **0.45.4** (2026-10-08), `drizzle-kit` **0.31.11** (2026-09-21) | `typeorm` **1.1.3** (2026-11-12) | `@mikro-orm/core` **7.2.13** (2026-11-27) |
| 다음 메이저 상태 | **8.0.0-rc.36** (2026-11-26). ⚠️ CLI 패키지 `prisma`의 npm `latest` 태그가 **이미 8 RC를 가리킴** | **1.0.0-rc.6** (2026-11-20, npm `rc` 태그). RC마다 호환성 깨지는 변경 있음 | 1.0.0 정식 출시 (2026-05-19). 0.3 계열도 `legacy` 태그로 유지보수 중 (0.3.31, 2026-07-13) | v7 안정 |
| NestJS 연동 패키지 | 없음 (직접 `PrismaService` 작성) | `@nestjs/drizzle` **0.0.2** (2026-10-12, 공식) | `@nestjs/typeorm` **12.0.3** (2026-11-06, 공식) | `@mikro-orm/nestjs` 7.1.0 (서드파티) |
| 주간 다운로드 (2026-11-23~29) | `@prisma/client` 약 2,231만 | 약 4,531만 | 약 693만 | 약 140만 |
| 패키지 모듈 형식 | client: CJS+ESM, 생성 클라이언트는 ESM 기본 | ESM (`"type": "module"`) | CJS+ESM 이중 (`index.mjs`) | ESM |

근거
- npm 레지스트리 조회(조사일): `https://registry.npmjs.org/<패키지명>` (dist-tags·time 필드), 다운로드: `https://api.npmjs.org/downloads/point/last-week/<패키지명>`
- Prisma 릴리스: https://github.com/prisma/prisma/releases
- Drizzle 릴리스: https://github.com/drizzle-team/drizzle-orm/releases
- TypeORM 릴리스: https://github.com/typeorm/typeorm/releases · 1.0 발표: https://typeorm.io/blog/typeorm-1-0 · InfoQ: https://www.infoq.com/news/2026/06/typeorm-1-released/
- Prisma 8 상태 글(Prisma 팀 작성, 2026-09-09): https://www.prisma.io/blog/is-prisma-8-ready-for-long-lived-production-apps — "8.0.0 정식은 4~8주 뒤", "Prisma 7은 향후 12개월 버그·보안 수정"

---

## 2. 평가 표

평가: ◎ 매우 좋음 · ○ 좋음 · △ 주의 필요 · ✕ 약점

| # | 평가 항목 | Prisma 7 | Drizzle 0.45 | TypeORM 1.1 |
|---|---|---|---|---|
| 1 | NestJS 12(ESM) 연동·공식 지원 | △ 공식 패키지 없음. 공식 문서에 수동 연동 레시피 있음 | ○ `@nestjs/drizzle` 공식 (단 0.0.2로 매우 새것) | ◎ `@nestjs/typeorm` 공식, 오래 검증됨 |
| 2 | TS 6 / ESM 호환 | ○ TS 컴파일러 API 의존 없음 [미확인: 내부 구현은 미열람]. ESM 클라이언트 기본 | ◎ TS 컴파일러 API 의존 없음 [코드 확인] | △ 런타임은 OK. **CLI가 `ts-node`(TS 컴파일러 API 사용, 유지보수 중단)** 에 기대므로 우회 필요. ESM에서 관계 타입에 `Relation<>` 래퍼 필수 |
| 3 | MariaDB 지원 | ○ 공식 (`provider = "mysql"` + `@prisma/adapter-mariadb`). 단 미해결 버그 있음 | △ **공식 지원 아님** (mysql2 드라이버로 MySQL 방언 사용). 관계형 쿼리(`db.query`)가 MariaDB에서 실패하는 이슈 오픈 | ◎ `type: "mariadb"` 공식 |
| 4 | 스키마 정의·ERD 옮기기 | ◎ 전용 스키마 언어(PSL), 가장 읽기 쉬움. CHECK 표현 불가 | ○ TS 함수로 정의, SQL과 1:1에 가까움. CHECK·ENUM·복합 PK 표현 가능 | ○ 클래스+데코레이터. Nest 스타일과 일치. CHECK는 `@Check()` |
| 5 | 마이그레이션 (DBA 관점) | ○ SQL 파일 생성, 수정 가능. 롤백(down) 없음. `migrate dev`에 shadow DB 필요 | ○ **오프라인** 스냅샷 비교로 SQL 파일 생성(DB 접속 불필요). 롤백 없음. `push`/`pull`은 MariaDB CHECK 버그 | ○ up/down 지원. **생성 시 실제 DB와 비교** → DB 상태에 따라 결과가 달라질 수 있음 |
| 6 | 트랜잭션·잠금·집계 | △ 대화형 트랜잭션 O, **`FOR UPDATE` API 없음 → raw SQL**. 조인 GROUP BY 집계는 raw/TypedSQL | ◎ `.for('update')`, 조인, `groupBy`, `sql\`\`` 모두 타입 지원 | ○ `setLock('pessimistic_write')` 지원. 집계는 `getRawMany()` → **결과 타입 없음** |
| 7 | 테스트(Vitest)·e2e | ○ `PrismaService` 모킹 쉬움. 실DB 테스트 시 트랜잭션 롤백 격리가 까다로움 | △ 체이닝 API라 단위 모킹이 번거로움 → 리포지토리 계층 모킹 권장. 실DB 테스트는 쉬움 | ○ `getRepositoryToken()` 모킹 표준. 실DB 테스트 쉬움 |
| 8 | 생태계·유지보수 | ◎ 매우 활발. 단 **7→8 전환기** | ◎ 매우 활발. 단 **0.x→1.0 전환기** | ○ 1.0 출시로 정비됨, 꾸준한 릴리스 |
| 9 | 주요 위험 | 메이저 전환(8), MariaDB 어댑터 버그, 시각 UTC 강제 | MariaDB 비공식, JSON 컬럼 반환값, 1.0 전환 | 약한 타입 안정성, CLI·ESM 설정 마찰 |

---

## 3. 항목별 상세

### 3.1 NestJS 12(ESM) 연동 방식과 공식 지원

- **Drizzle** — `@nestjs/drizzle`(공식). `DrizzleModule.forRoot()/forRootAsync()`에 `drizzle` 함수와 연결 정보를 넘기고 `@InjectDrizzle()`로 주입한다. `forFeature()` 단계 없이 DB 인스턴스 하나가 전역 제공된다. 트랜잭션 전파가 필요하면 `nestjs-cls` 사용을 안내한다. 문서는 Drizzle v1(`rc` 태그) 기준이지만 패키지는 `drizzle-orm >=0.35.0`도 지원(peer: `>=0.35.0 || >=1.0.0-0`)하고, v0.x와는 **관계·관계형 쿼리만 다르다**고 명시한다. [확인] https://docs.nestjs.com/data/drizzle.md
  - 주의: `@nestjs/drizzle`은 0.0.2(2026-10-12)로 출시 직후다. 기능이 얇아(DB 인스턴스 주입 정도) 문제가 생겨도 직접 Provider로 대체하기 쉽다.
- **TypeORM** — `@nestjs/typeorm`(공식). `TypeOrmModule.forRoot()` + `forFeature([Entity])` + `@InjectRepository()`. 트랜잭션은 `QueryRunner` 또는 `dataSource.transaction()`. peer: `typeorm ^0.3.0 || ^1.0.0-dev` — `1.x` 정식판이 이 범위에 들어가는지는 [미확인] (semver상 `^1.0.0-dev`는 `1.1.3`을 포함). 다른 자료에서 TypeORM 1.0은 `@nestjs/typeorm` 11.0.1 이상 필요라 안내. [확인] https://docs.nestjs.com/data/typeorm.md
- **Prisma** — NestJS 문서가 "Prisma has no Nest-specific package"라고 명시. `PrismaClient`를 상속한 `PrismaService`를 직접 만들어 주입한다. Prisma 7은 드라이버 어댑터가 필수이며 MySQL/MariaDB는 `@prisma/adapter-mariadb`. 문서가 "`latest` 태그가 Prisma 8 프리릴리스를 가리킬 수 있으니 `prisma@7`처럼 메이저를 고정하라"고 경고한다. [확인] https://docs.nestjs.com/data/prisma.md
- **MikroORM** — `@mikro-orm/nestjs`는 NestJS 문서에 실려 있지만 서드파티. [확인] https://docs.nestjs.com/data/mikroorm.md
- 참고: `@nestjs/outbox`(공식, 트랜잭셔널 아웃박스)는 MySQL/MariaDB에서 Drizzle(`mysql2`)·TypeORM(`mysql`/`mariadb`)·Prisma(`adapter-mariadb`)·Kysely를 지원하고 MikroORM은 목록에 없다. 푸시 발송을 아웃박스로 처리하게 될 경우 세 후보 모두 사용 가능. [확인] https://docs.nestjs.com/reliability/outbox.md

### 3.2 TypeScript 6 / ESM 호환성

이 프로젝트는 TS `~6.0.3` 고정이며 TS 7(컴파일러 API 없음) 문제를 겪었다. 따라서 **도구가 TS 컴파일러 API를 쓰는지**가 핵심이다.

| 후보 | TS 컴파일러 API 의존 | ESM 이슈 |
|---|---|---|
| Drizzle | **없음.** `drizzle-kit` 0.31.11의 의존성은 `esbuild`, `tsx`, `@esbuild-kit/esm-loader`, `brocli`이고 번들(`bin.cjs`)에서 `require("typescript")`가 없다. 1.0 RC의 `drizzle-kit`은 `oxc-parser`(Rust 기반)를 쓴다. [코드 확인] | `drizzle-orm`은 ESM 패키지. 상대 import `.js` 규칙과 충돌 없음 |
| Prisma | `prisma generate`가 TS 파일을 생성하지만 컴파일러 API 사용 여부는 [미확인]. `@prisma/client` peer `typescript >=5.4.0`. 실제로 TS 6.0.3 + Prisma 7.9.1 사용 환경이 이슈에 보고됨(TS 무관 이슈) → 동작은 하는 것으로 보임 | 생성 클라이언트가 ESM 기본, import 시 `./generated/prisma/client.js`처럼 `.js` 사용. 생성 코드가 `src/` 안에 들어가므로 lint·typecheck 대상에서 제외 설정 필요 |
| TypeORM | 런타임은 무관. **CLI**(`migration:generate/run`)가 TS 데이터소스 파일을 읽을 때 `ts-node`(peer)를 쓰는데, `ts-node`는 **TS 컴파일러 API 기반이고 2023년 이후 릴리스가 없다** [미확인: TS 6과의 실제 충돌 여부]. 우회: 빌드된 `dist/*.js`로 CLI 실행, 또는 `node --import tsx` | ESM 프로젝트에서 순환 import 문제로 관계 프로퍼티를 `Relation<T>`로 감싸야 함. [확인] https://github.com/typeorm/typeorm/commit/3a694dd3e99699e7284709c53967a5dfcb1e1806 · 데코레이터 메타데이터(`emitDecoratorMetadata`) 필요 — 현재 tsconfig에 이미 켜져 있음 |
| MikroORM | `TsMorphMetadataProvider`는 `ts-morph`(= TS 컴파일러 API) 사용 → **이 프로젝트에선 피해야 함**. `ReflectMetadataProvider`(데코레이터 메타데이터)를 쓰면 회피 가능 [확인] https://mikro-orm.io/docs/metadata-providers | ESM에서 `Rel<T>` 래퍼 필요 |

- 세 후보 모두 GitHub에서 "TypeScript 6" 호환성 이슈를 검색했으나 명시적 보고를 찾지 못했다(검색 결과 기준, 이슈 트래커 전수 확인은 아님 → [미확인]).
- Vitest(Vite 8) 변환기에서 데코레이터 메타데이터가 생성되어야 TypeORM 컬럼 타입 추론이 동작한다. Nest DI가 이미 테스트에서 동작하므로 문제 없을 것으로 보이나 [미확인] — TypeORM 선택 시 `@Column({ type: ... })`를 항상 명시하면 이 의존을 없앨 수 있다.

### 3.3 MariaDB 지원 수준

- **TypeORM** — `type: "mariadb"`를 공식 데이터소스 타입으로 제공, 클라이언트는 `mysql2`만 지원(1.0에서 `mysql` 드라이버 제거). `timezone` 옵션 기본값 `local` → 명시 필요. [확인] https://typeorm.io/docs/drivers/mysql · https://typeorm.io/docs/releases/1.0/upgrading-from-0.3/
- **Prisma** — MySQL provider로 "MySQL 5.6+ 또는 MariaDB 10.0+" 지원, 런타임은 MariaDB 공식 커넥터 기반 `@prisma/adapter-mariadb`(`mariadb` 3.5.4). [확인] https://www.prisma.io/docs/orm/overview/databases/mysql
  - 미해결 이슈(2026-11-30 기준, 일부): `migrate deploy`가 MariaDB 11.4/11.8에서 빈 오류로 실패(#29838, 오픈) · Date 파라미터를 UTC ISO 문자열로 직렬화(#29728, 오픈) · 자기참조 관계 필터 `updateMany` 실패(#31216, 오픈) · `$queryRaw`가 JSON을 문자열로 반환하던 회귀(#30818, 수정됨). [확인] https://github.com/prisma/prisma/issues/29838 · https://github.com/prisma/prisma/issues/29728 · https://github.com/prisma/prisma/issues?q=is%3Aissue%20mariadb%20adapter
  - Prisma 8의 MySQL은 rc.21~23(2026-10~11), **MariaDB 전용 클라이언트는 rc.25**에 들어온 단계. [확인] https://github.com/prisma/prisma/releases
- **Drizzle** — 공식 문서는 `mysql2` 드라이버로 MySQL을 지원한다고만 하고 **MariaDB는 언급하지 않는다**. [확인] https://orm.drizzle.team/docs/get-started-mysql
  - 관계형 쿼리(`db.query`)가 MySQL용 SQL에 `LEFT JOIN LATERAL`을 쓰는데 MariaDB는 LATERAL을 지원하지 않아 실패한다는 이슈와 "`mode: mariadb` 추가" 요청이 **오픈 상태**. [확인] https://github.com/drizzle-team/drizzle-orm/issues/2007 · https://github.com/drizzle-team/drizzle-orm/issues/1100
  - `drizzle-kit push`가 CHECK 제약이 있는 MariaDB에서 스키마 읽기 중 실패(`generate`는 정상) — 오픈. [확인] https://github.com/drizzle-team/drizzle-orm/issues/5550
  - `serial()` 사용 시 MariaDB에서 문법 오류 — `bigint().autoincrement()`를 쓰면 회피. [확인] https://github.com/drizzle-team/drizzle-orm/issues/3333
  - MySQL generate가 CHECK가 걸린 컬럼 이름 변경 시 CHECK를 먼저 지우지 않음(오픈) [확인] https://github.com/drizzle-team/drizzle-orm/issues/6533 → 생성 SQL을 DBA가 검토해야 하는 이유.
  - **JSON 컬럼 주의** [코드 확인 + 추론]: MariaDB의 `JSON`은 `LONGTEXT` + `json_valid` CHECK의 별칭이다(https://mariadb.com/docs/server/reference/data-types/string-data-types/json). Drizzle 0.45.4의 MySQL `json()` 컬럼은 읽을 때 파싱(`mapFromDriverValue`)을 하지 않고 드라이버(`mysql2`)에 맡긴다. `mysql2`는 MySQL의 JSON 타입만 자동 파싱하므로, **MariaDB에서는 문자열이 반환되는데 타입은 객체로 표시될 가능성이 높다.** → `customType`으로 JSON 컬럼을 정의(읽을 때 `JSON.parse`)해야 함. PoC 필수 확인 항목.
- **MikroORM** — 전용 `@mikro-orm/mariadb` 드라이버(내부적으로 `@mikro-orm/mysql` + Kysely 의존). [확인] npm 레지스트리, https://mikro-orm.io/docs/usage-with-sql

### 3.4 스키마 정의 방식과 ERD → 스키마 옮기기

ERD v1.0의 까다로운 요소별 표현 가능 여부:

| ERD 요소 | Prisma 7 | Drizzle | TypeORM |
|---|---|---|---|
| 복합 PK (`tuition_package_lecture`, `quiz_question_concept`, `quiz_result`) | `@@id([a, b])` ◎ | `primaryKey({ columns: [...] })` ◎ | `@PrimaryColumn()` 여러 개 ○ |
| 복합 UNIQUE (`academy_member(academy_id,user_id)` 등) | `@@unique` ◎ | `unique().on(...)` ◎ | `@Unique([...])` ◎ |
| self FK (`lecture_session.makeup_for_session_id`) | 자기 관계 + `@relation(name)` ○ (자기참조 필터 `updateMany` 버그 #31216 주의) | `foreignKey({ columns, foreignColumns })` 또는 `references((): AnyMySqlColumn => ...)` ○ | `@ManyToOne(() => LectureSession)` ○ (ESM: `Relation<>`) |
| JSON (`payment.raw_response`, `quiz_question.choices` 등) | `Json` ○ — 값 타입은 `JsonValue`(구체 타입 없음) | `json().$type<T>()` 로 구체 타입 지정 ◎, 단 MariaDB 반환값 문제(§3.3)로 `customType` 필요 | `@Column('json')` ○ — 타입은 직접 선언(검증 없음) |
| ENUM (다수) | `enum` 블록 → MySQL `ENUM` ◎ | `mysqlEnum('col', [...])` ◎ (상수 배열 재사용 가능) | `@Column({ type: 'enum', enum })` ◎ |
| CHECK (`quiz.max_attempts >= 1`) | **스키마·Migrate에서 미지원** → 마이그레이션 SQL 수동 추가 ✕ (지원표의 CHECK도 "MySQL 8+" 기준) [확인] https://www.prisma.io/docs/orm/v7/reference/database-features | `check('name', sql\`...\`)` ○ (MySQL 모듈에 존재 [코드 확인]) | `@Check(...)` ○ [미확인: MariaDB에서 생성 SQL 확인 필요] |
| `BIGINT` PK | `BigInt` → JS `bigint` (JSON 직렬화 시 변환 필요) | `bigint({ mode: 'number' })` 선택 가능 | `bigint` → 기본 **문자열** 반환 |
| `DATETIME` / `DATE` / `TIME` | `DateTime` 기본 `DATETIME(3)`, `@db.Date`, `@db.Time` | `datetime()`, `date()`, `time()` — mode 선택(Date/문자열) | `datetime`, `date`, `time` |

- **ERD → 스키마 난이도**: 약 30개 테이블 기준 세 후보 모두 하루 이내 분량. Prisma 스키마가 가장 짧고 읽기 쉽고, Drizzle은 SQL 컬럼 정의와 거의 같은 모양이라 **DBA가 ERD와 대조하기 쉽다**. TypeORM은 클래스·데코레이터로 길어지지만 NestJS 코드 스타일과 같다.
- **공유 타입 방침과의 관계**: 세 후보 모두 ORM 모델 타입(`$inferSelect`, Prisma 생성 타입, 엔티티 클래스)이 생긴다. 현재 방침대로 `packages/shared`에는 노출하지 않고 DTO를 따로 둔다. Drizzle은 `mysqlEnum`에 넣을 값 배열을 `@academy/shared`의 도메인 상수(`MemberRole` 등)에서 가져다 쓰면 ENUM 값이 한 곳에서 관리된다(반대 방향 의존은 금지).

### 3.5 마이그레이션 — DBA가 관리하기 쉬운가

| 항목 | Prisma 7 | Drizzle (drizzle-kit) | TypeORM |
|---|---|---|---|
| 생성 방식 | `prisma migrate dev` — 스키마 vs 마이그레이션 이력을 **shadow DB**에서 재생해 비교 → `prisma/migrations/<시각>_<이름>/migration.sql` | `drizzle-kit generate` — 이전 `snapshot.json` vs 현재 TS 스키마를 **오프라인 비교**(DB 접속 불필요) → `drizzle/<시각>_<이름>/migration.sql` + `snapshot.json` | `typeorm migration:generate` — 엔티티 vs **실제 DB 스키마** 비교 → TS(또는 JS) 클래스 파일 |
| 산출물 형태 | 순수 SQL | 순수 SQL (+ 스냅샷 JSON) | TS 코드 안의 SQL 문자열 (`queryRunner.query(...)`) |
| 생성 후 수정 | 가능 (적용 전) | 가능. 빈 마이그레이션(`--custom`)으로 수동 SQL 추가 가능 [미확인: 1.0에서 옵션명] | 가능 |
| 롤백(down) | **없음** (전진만). `migrate diff`로 역방향 SQL 생성은 가능 [미확인] | **없음**. 요청 논의·PR이 오픈 상태 [확인] https://github.com/drizzle-team/drizzle-orm/discussions/1339 | **up/down 지원** ◎ |
| 운영 적용 | `prisma migrate deploy` | `drizzle-kit migrate` 또는 코드에서 `migrate()` | `typeorm migration:run` 또는 `migrationsRun: true` |
| 이력 테이블 | `_prisma_migrations` | Drizzle 이력 테이블 [미확인: 테이블명] | `migrations` |
| 주의 | shadow DB 생성 권한(`CREATE DATABASE`) 필요 [미확인: MariaDB 권한 세부] · MariaDB `migrate deploy` 빈 오류 버그(#29838) | `push`·`pull`(DB 직접 비교)은 MariaDB CHECK 버그 → **`generate` + `migrate`만 쓰는 방식**이면 회피 · 컬럼 이름 변경 시 대화형 질문 | DB 상태에 따라 생성 결과가 달라짐 · MariaDB JSON이 LONGTEXT로 보여 매번 변경으로 잡힐 가능성 [미확인] · `synchronize: true`는 운영 데이터 손실 위험(Nest 문서 경고) |

출처: https://orm.drizzle.team/docs/migrations · https://typeorm.io/docs/migrations/generating · https://docs.nestjs.com/data/prisma.md · https://docs.nestjs.com/data/typeorm.md

- **DBA 관점 정리**: 세 후보 모두 "SQL 파일을 DBA가 검토·수정 후 적용"하는 흐름이 가능하다. **Drizzle은 DB 없이 생성되므로 결과가 결정적**(같은 스키마 → 같은 SQL)이라 리뷰가 가장 단순하다. TypeORM은 롤백 파일이 있는 대신, 생성이 실제 DB에 의존한다. 전진 전용(Prisma·Drizzle)인 경우 "롤백 = 역방향 마이그레이션을 새로 작성 + 배포 전 백업"을 운영 규칙으로 정해야 한다.
- 요구사항상 **배포는 당분간 로컬 개발만**이므로(`docs/pm/requirements.md` 0장), 현 단계에서 롤백 부재의 영향은 작다(로컬 DB는 다시 만들면 됨). 실서버 이전 시점에 운영 절차를 다시 정하면 된다.

### 3.6 트랜잭션·잠금·복잡 쿼리 표현력

ERD의 대표 시나리오 세 가지로 비교한다 (코드는 설명용 의사 코드).

**(A) 가족 코드 학부모 2명 제한 — `SELECT ... FOR UPDATE`**
- Drizzle: 트랜잭션 콜백 안에서 `tx.select().from(family).where(...).for('update')` — 타입 지원. MySQL select 빌더에 `for(strength, config)` 메서드가 0.45.4와 1.0.0-rc.6 모두 존재. [코드 확인] `drizzle-orm/mysql-core/query-builders/select.d.ts`
- TypeORM: `manager.createQueryBuilder(Family, 'f').setLock('pessimistic_write')...` 또는 `findOne({ lock: { mode: 'pessimistic_write' } })` [미확인: 1.x 문서에서 재확인 필요하나 0.3부터 있던 API]
- Prisma: 잠금 API가 문서에 없다. 공식 문서는 낙관적 동시성(`version` 컬럼 + `updateMany`)이나 `Serializable`+재시도를 권한다 → `tx.$queryRaw\`SELECT ... FOR UPDATE\``로 raw SQL 필요(결과 타입 수동). 대화형 트랜잭션 기본 timeout 5초. [확인] https://www.prisma.io/docs/orm/v7/prisma-client/queries/transactions

**(B) 응시 제출 트랜잭션 — `quiz_attempt` + `quiz_answer` 다건 + `quiz_result` upsert**
- 세 후보 모두 가능. Drizzle은 `onDuplicateKeyUpdate`, Prisma는 `upsert`, TypeORM은 `upsert`/`orUpdate`.
- 서비스 간 트랜잭션 전파: Drizzle·Prisma·TypeORM 모두 `nestjs-cls` + `@nestjs-cls/transactional` 어댑터로 해결 가능(Nest 문서가 Drizzle·Prisma에 대해 안내). `nestjs-cls` 7.1.0 / `@nestjs-cls/transactional` 4.0.4가 Nest `<13` 지원. [확인] npm 레지스트리

**(C) 개념별 정답률 — `quiz_answer` × `quiz_attempt` × `quiz_question_concept` × `concept`, GROUP BY**
- Drizzle: `select({ conceptId, name, correct: sql<number>\`SUM(...)\`, total: count() }).from(...).innerJoin(...).groupBy(...)` — 조인·그룹·결과 타입이 모두 코드에서 추론된다. raw로 빠지는 부분은 `sql\`\`` 조각(타입 명시) 정도. ◎
- TypeORM: QueryBuilder로 작성 가능하지만 `getRawMany()` 결과는 타입이 없어 수동 타입 선언·변환 필요. △
- Prisma: `groupBy`는 관계를 넘는 조인 집계를 못 하므로 `$queryRaw` 또는 **TypedSQL**(`prisma/sql/*.sql` → 타입 생성). TypedSQL은 생성 시 **DB 접속 필요**, 인자 타입 추론은 "MySQL 8.0+" 기준이라 MariaDB에서의 추론은 [미확인]. [확인] https://www.prisma.io/docs/orm/v7/prisma-client/using-raw-sql/typedsql

**결론**: 이 프로젝트의 핵심 로직(잠금·집계·금액 계산)은 SQL에 가까울수록 다루기 쉽다. Drizzle이 가장 적게 raw SQL로 빠진다.

### 3.7 테스트(Vitest)·e2e에서 테스트 DB 다루기

공통 전제(합의됨): 테스트 DB는 Docker 로컬 MariaDB.

| 항목 | Prisma | Drizzle | TypeORM |
|---|---|---|---|
| 단위 테스트(모킹) | `{ provide: PrismaService, useValue: mock }` — 단순 ◎ | `getDrizzleToken()`으로 교체 가능하나 체이닝 API라 모킹이 번거로움 → **서비스가 리포지토리 클래스를 거치게 하고 그 클래스를 모킹** 권장 △ | `getRepositoryToken(Entity)` — 표준 ◎ |
| e2e 스키마 준비 | `prisma migrate deploy` (CLI) | 코드에서 `migrate(db, { migrationsFolder })` → Vitest `globalSetup`에서 호출 쉬움 ◎ | `dataSource.runMigrations()` ◎ |
| 테스트 격리 | 대화형 트랜잭션 롤백으로 감싸기가 까다로움(timeout, 클라이언트 구조) → 테이블 TRUNCATE 방식 | 트랜잭션 롤백 또는 TRUNCATE 모두 가능 | `QueryRunner` 롤백 또는 TRUNCATE |
| 비고 | 생성 클라이언트를 테스트 전에 `prisma generate` 해야 함(turbo 파이프라인에 추가) | 생성 단계 없음 | 생성 단계 없음 |

출처: Nest 문서 각 장의 Testing 절 (https://docs.nestjs.com/data/drizzle.md, https://docs.nestjs.com/data/prisma.md, https://docs.nestjs.com/data/typeorm.md)

### 3.8 생태계·유지보수 활발도

- **Prisma**: 매우 활발(주간 2천만+). 그러나 Prisma 8은 "Prisma Next"로 불리던 **구조 전면 개편**(`prisma generate` → `prisma contract emit`, 스키마 파일 헤더 등)이고, 8의 MySQL/MariaDB 지원은 막 추가된 단계다. Prisma 7은 2026-09 기준 12개월 유지(대략 2027-09까지)라, **지금 7로 시작하면 1년 안에 8로의 큰 마이그레이션이 예정**된다. [확인] https://www.prisma.io/blog/is-prisma-8-ready-for-long-lived-production-apps · https://www.prisma.io/docs/orm/v8/contract-authoring/the-contract-artifact
- **Drizzle**: 매우 활발(주간 4.5천만). 1.0이 RC 단계(beta.1이 2025-03, rc.1이 2026-05)로 길게 이어지고 있으며, RC 사이에도 호환이 깨진다(예: rc.6에서 `mysql2` 결과의 `bigint`·`decimal`·날짜를 기본 **문자열**로 반환하도록 변경). [확인] https://github.com/drizzle-team/drizzle-orm/releases
- **TypeORM**: 2024-10 운영 체제 개편 후 2025년 PR 575건 병합, 2026-05 1.0 출시, 이후 1.1.x 패치가 매월. 유지보수가 재개된 상태. [확인] https://typeorm.io/blog/typeorm-1-0
- **MikroORM**: 활발(v6·v7 병행 릴리스), 규모는 상대적으로 작음.

### 3.9 위험 요소 정리

| 후보 | 위험 | 영향 | 완화책 |
|---|---|---|---|
| Drizzle | MariaDB 비공식 | 일부 기능(관계형 쿼리 `db.query`, `push`/`pull`) 실패 | **`db.query` 사용 금지**(select 빌더+조인만), 마이그레이션은 `generate`+`migrate`만, PoC로 검증 |
| Drizzle | JSON 컬럼이 문자열로 반환될 가능성 | 타입과 실제 값 불일치 | `customType` JSON 컬럼 공통 정의 |
| Drizzle | 0.45 → 1.0 전환 | 업그레이드 작업 | `db.query`를 안 쓰면 차이가 작음(Nest 문서: "관계·관계형 쿼리만 다름"). 단 rc.6의 `bigint`/날짜 반환 형식 변경은 확인 필요 |
| Drizzle | `@nestjs/drizzle` 0.0.2 | 초기 버그 | 얇은 모듈이라 자체 Provider로 대체 쉬움 |
| Drizzle | 롤백 없음 | 배포 실패 시 수동 복구 | 역방향 마이그레이션 작성 규칙 + 배포 전 백업 |
| TypeORM | 타입 안정성 약함 | raw 결과·관계 로딩에서 런타임 오류 | 집계 결과 타입을 DTO로 명시 변환, 테스트 강화 |
| TypeORM | CLI가 `ts-node` 의존 | TS 6 + ESM에서 CLI 설정 마찰 | 빌드 산출물(`dist`)로 CLI 실행 |
| TypeORM | `migration:generate`가 실제 DB에 의존 | 환경마다 결과 상이 | 항상 깨끗한 Docker DB에서 생성 |
| Prisma | 7→8 메이저 전환, `prisma` CLI `latest`=8 RC | 설치 실수, 1년 내 대규모 이전 | 버전 고정. 근본 해결 아님 |
| Prisma | MariaDB 어댑터 미해결 버그 | 배포·시각 처리 오류 | 이슈 추적. 근본 해결 아님 |
| Prisma | 잠금 API·CHECK 미지원 | raw SQL·수동 SQL 증가 | — |
| 공통 | MariaDB 11.6.2+ REPEATABLE READ에서 잠금 시 오류 1020 가능 (`innodb_snapshot_isolation`) | 가족 코드 가입 등 잠금 트랜잭션이 간헐 실패 | DBA가 격리 수준(READ COMMITTED 검토)·재시도 정책 결정. [확인] https://docs.nestjs.com/reliability/outbox.md (MariaDB caveats) |

---

## 4. 추천

### 1순위: Drizzle ORM (`drizzle-orm` 0.45.x + `drizzle-kit` 0.31.x, `@nestjs/drizzle`)
**조건**: ① 관계형 쿼리 API(`db.query`) 사용 금지 — select 빌더와 명시적 조인만 사용, ② 마이그레이션은 `generate`(오프라인) → DBA 검토 → `migrate`만 사용(`push`/`pull` 금지), ③ JSON 컬럼은 `customType` 공통 정의, ④ **PoC 통과 후 확정**.

이유
1. **타입 안정성 최우선 기준에 가장 부합** — 잠금(`.for('update')`), 조인·GROUP BY 집계, upsert가 모두 타입 추론되어, 이 프로젝트의 핵심 로직(가족 코드 동시성, 개념별 정답률, 청구 금액 계산)이 raw SQL로 거의 빠지지 않는다.
2. **마이그레이션 안전성** — DB 접속 없이 스키마 비교로 순수 SQL을 생성하므로 결과가 결정적이고, DBA가 SQL 파일 그대로 검토·수정할 수 있다. CHECK·ENUM·복합 PK·self FK를 스키마에서 표현할 수 있다.
3. **TS 6 고정 환경에 안전** — 런타임·CLI 모두 TS 컴파일러 API에 의존하지 않는다 [코드 확인]. 코드 생성 단계도 없다.
4. **NestJS 12 공식 패키지** 존재, ESM 패키지.
5. 유지보수성 — 스키마가 SQL 컬럼 정의와 거의 1:1이라 ERD 문서와 대조가 쉽다.

0.45.x를 권하는 이유: 1.0은 아직 RC이고 RC 사이에 호환이 깨지는 변경이 계속 들어오고 있다. `db.query`를 쓰지 않으면 0.x와 1.0의 차이가 작아 나중에 올리기 쉽다. (1.0 RC로 시작할지는 §7 Q2에서 결정)

### 2순위: TypeORM 1.1.x (`@nestjs/typeorm`)
Drizzle PoC에서 MariaDB 관련 문제가 해결되지 않으면 택한다.
- 장점: MariaDB 공식 지원, NestJS 공식 통합이 가장 오래 검증됨, 비관적 잠금 API, up/down 마이그레이션.
- 1순위가 아닌 이유: 우선순위 1인 **타입 안정성이 가장 약하다**(raw 집계 결과에 타입 없음, 관계 로딩 여부가 타입에 드러나지 않음). 마이그레이션 생성이 실제 DB 상태에 의존. CLI가 `ts-node`에 기대어 TS 6·ESM 환경에서 설정 마찰.

### 선택하지 않은 후보와 이유
- **Prisma 7** — 단독으로 보면 스키마 가독성·클라이언트 타입이 가장 좋지만, ① Prisma 8이 구조를 바꾸는 메이저 전환 중이고 8의 MariaDB 지원은 이제 막 들어왔으며 7의 지원 기간은 약 1년, ② MariaDB 어댑터에 `migrate deploy`·시각 직렬화 관련 미해결 버그, ③ `FOR UPDATE`·CHECK를 지원하지 않아 우리 ERD의 핵심 요구에서 raw/수동 SQL이 필요, ④ NestJS 공식 패키지 없음. Prisma 8이 정식 출시되고 MariaDB 지원이 안정된 뒤라면 재검토 가치가 있다.
- **MikroORM 7** — 유일하게 전용 MariaDB 드라이버가 있어 추가 검토했으나, NestJS 공식 패키지가 아니고(서드파티), Unit of Work·Identity Map 개념이 팀(에이전트 포함)의 구현·검토 난도를 높이며, 소규모(학원당 100명 이하) CRUD 위주 서비스에서 이점이 적다. ts-morph 메타데이터 공급자는 TS 컴파일러 API에 의존하므로 쓰면 안 된다.
- **Kysely**(쿼리 빌더, 참고) — 타입 안전 SQL 빌더로 MariaDB 방언 지원 여부와 무관하게 SQL을 그대로 쓰기 좋지만 ORM이 아니어서 스키마 정의·마이그레이션 생성 도구가 없다(마이그레이션을 손으로 작성). 후보 목록 범위 밖이라 상세 평가하지 않았다.

---

## 5. PoC 제안 (확정 전 검증, 사용자 승인 시 진행)

Docker MariaDB(버전은 DBA 결정)에서 아래만 검증한다. 결과는 이 문서에 부록으로 추가.
1. 대표 테이블: `user`, `academy`, `academy_member`, `family`, `lecture`, `lecture_session`(self FK), `quiz`(CHECK), `quiz_question`(JSON), `quiz_question_concept`(복합 PK), `quiz_attempt`, `quiz_answer`, `concept`
2. `drizzle-kit generate`로 만든 SQL이 MariaDB에 그대로 적용되는지, CHECK·ENUM·FK 이름이 의도대로인지
3. JSON 컬럼 읽기 결과가 객체인지(`customType` 필요 여부)
4. 두 연결로 동시에 학부모 가입 → `FOR UPDATE`로 3번째가 막히는지(격리 수준별)
5. 개념별 정답률 쿼리가 raw SQL 없이 타입 추론되는지
6. `pnpm typecheck && pnpm lint && pnpm test` 통과, Vitest `globalSetup`에서 `migrate()` 동작
- PoC 코드는 브랜치에서만 작성하고, 확정되지 않으면 버린다.

---

## 6. 추천안(Drizzle) 채택 시 DBA 검토 포인트

1. **스키마·마이그레이션 파일 위치와 소유권** — 제안: 스키마 `apps/api/src/db/schema/*.ts`, 마이그레이션 `apps/api/drizzle/`(SQL + 스냅샷), 설정 `apps/api/drizzle.config.ts`. 스키마 파일은 DBA 소유(CLAUDE.md), 백엔드는 변경 요청만. 스키마가 `apps/api` 안에 있어도 되는지, 별도 패키지(`packages/db`)로 뺄지 결정 필요.
2. **마이그레이션 운영 규칙** — `generate` → 생성 SQL 검토(특히 컬럼 이름 변경·CHECK가 걸린 컬럼, 이슈 #6533) → `migrate`. `push`/`pull` 금지. 롤백이 없으므로 역방향 마이그레이션 작성 규칙과 배포 전 백업 절차.
3. **시각·타임존** — Drizzle `datetime({ mode: 'date' })`은 쓸 때 `toISOString()`(UTC)으로 변환하고 읽을 때 `Z`를 붙여 UTC로 해석한다 [코드 확인: `mysql-core/columns/datetime.js`]. 즉 **DB에 UTC로 저장하는 것이 자연스럽다.** 회차 판정 시각(`checkin_opens_at` 등)·`DATE` 컬럼(`started_on`, `due_date`)의 KST 경계 처리와 함께 "UTC vs KST" 미해결 질문을 결론 내 주기 바람. (참고: Prisma도 DateTime을 UTC로 다룬다는 커뮤니티 보고가 있음 [미확인: 공식 문서], TypeORM은 `timezone` 옵션 기본 `local`)
4. **ENUM 표현** — `mysqlEnum` 값 배열을 `@academy/shared` 상수에서 가져올지(값 단일 관리), ENUM 값 추가·순서 변경 시 `ALTER TABLE` 영향.
5. **CHECK 제약** — `quiz.max_attempts >= 1` 등은 `check()`로 표현. MariaDB에서 CHECK 이름·생성 SQL 확인. `push`가 CHECK 때문에 실패하는 이슈(#5550) 때문에 `push`를 쓰지 않는 규칙과 연결.
6. **JSON 컬럼** — MariaDB `JSON` = `LONGTEXT` + `json_valid` CHECK. 컬럼 타입을 `JSON`으로 둘지 `LONGTEXT`로 둘지, Drizzle `customType` 공통 정의 방식.
7. **PK 타입** — `BIGINT AUTO_INCREMENT`를 `bigint({ mode: 'number' })`로 받을지(JS 안전 정수 범위 내, 이 규모면 충분) 문자열/`bigint`로 받을지. `serial()` 사용 금지(MariaDB 문법 오류 이슈 #3333).
8. **FK 이름·ON DELETE 정책** — Drizzle 자동 생성 이름이 길어질 수 있음(MariaDB 식별자 64자 제한), 명명 규칙 결정.
9. **격리 수준과 잠금** — MariaDB 버전(11.4 LTS / 11.8 LTS 등)과 `innodb_snapshot_isolation`에 따른 오류 1020 가능성, 기본 격리 수준(REPEATABLE READ 유지 vs READ COMMITTED), 재시도 정책.
10. **로컬·테스트 DB** — docker-compose MariaDB 버전 고정, 테스트용 DB 분리(이름·계정), 문자셋 `utf8mb4` / 콜레이션.
11. **`bill_item` 중복 차감 방지** — ERD의 "UNIQUE(`session_id`, 청구 학생)"은 `bill_item`에 학생 컬럼이 없어 DB UNIQUE로 직접 표현이 안 된다(학생은 `bill`에 있음). 서비스 검증으로 할지, 컬럼을 추가할지 DBA 판단 필요. (ORM과 무관하지만 스키마 작성 시 걸리는 지점)

---

## 7. 사용자가 결정해야 할 질문

- **Q1. PoC 진행 여부** — 확정 전에 Drizzle PoC(§5, 약 1~2일)를 진행할까요, 아니면 문서 검토만으로 결정할까요? (권장: PoC 진행)
- **Q2. Drizzle 버전 노선** (Drizzle 선택 시) — (a) **0.45.x 안정판으로 시작**, 1.0 정식 후 업그레이드 (권장) / (b) NestJS 문서가 쓰는 **1.0 RC로 시작**(업그레이드는 피하지만 RC마다 호환 깨짐 감수)
- **Q3. 롤백 정책** — 전진 전용 마이그레이션(Drizzle·Prisma)을 받아들이고 "역방향 마이그레이션 + 배포 전 백업"으로 운영할지, up/down이 필수라면 TypeORM 쪽으로 기울어야 함. (현재 "로컬 개발만" 단계라 전진 전용으로도 충분하다고 판단)
- **Q4. 우선순위 재확인** — "MariaDB 공식 지원"을 타입 안정성보다 우선한다면 1·2순위가 뒤바뀐다(TypeORM 1순위). 현재 지시된 우선순위(타입 안정성 > 마이그레이션 안전성 > 유지보수성)대로 Drizzle을 1순위로 두었다.

---

## 부록: 근거 링크 모음
- NestJS: https://docs.nestjs.com/data/drizzle.md · https://docs.nestjs.com/data/typeorm.md · https://docs.nestjs.com/data/prisma.md · https://docs.nestjs.com/data/mikroorm.md · https://docs.nestjs.com/reliability/outbox.md
- Prisma: https://github.com/prisma/prisma/releases · https://www.prisma.io/blog/is-prisma-8-ready-for-long-lived-production-apps · https://www.prisma.io/docs/orm/overview/databases/mysql · https://www.prisma.io/docs/orm/v7/reference/database-features · https://www.prisma.io/docs/orm/v7/prisma-client/queries/transactions · https://www.prisma.io/docs/orm/v7/prisma-client/using-raw-sql/typedsql · https://www.prisma.io/docs/orm/v8/contract-authoring/the-contract-artifact · 이슈 #29838 #29728 (https://github.com/prisma/prisma/issues/29838, https://github.com/prisma/prisma/issues/29728)
- Drizzle: https://github.com/drizzle-team/drizzle-orm/releases · https://orm.drizzle.team/docs/get-started-mysql · https://orm.drizzle.team/docs/migrations · 이슈 https://github.com/drizzle-team/drizzle-orm/issues/2007 · /1100 · /3333 · /5404 · /5550 · /6533 · 롤백 논의 https://github.com/drizzle-team/drizzle-orm/discussions/1339
- TypeORM: https://github.com/typeorm/typeorm/releases · https://typeorm.io/blog/typeorm-1-0 · https://typeorm.io/docs/releases/1.0/upgrading-from-0.3/ · https://typeorm.io/docs/drivers/mysql · https://typeorm.io/docs/migrations/generating · ESM `Relation<>`: https://github.com/typeorm/typeorm/commit/3a694dd3e99699e7284709c53967a5dfcb1e1806
- MikroORM: https://mikro-orm.io/docs/metadata-providers · https://mikro-orm.io/docs/usage-with-sql
- MariaDB JSON: https://mariadb.com/docs/server/reference/data-types/string-data-types/json
- 직접 확인한 패키지 파일(jsDelivr CDN): `drizzle-orm@0.45.4` / `@1.0.0-rc.6`의 `mysql-core/query-builders/select.d.ts`(`for()`), `mysql-core/checks.d.ts`, `mysql-core/columns/json.js`, `mysql-core/columns/datetime.js`; `drizzle-kit@0.31.11`의 `package.json`·`bin.cjs`
