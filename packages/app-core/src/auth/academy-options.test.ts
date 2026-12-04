// 학원 전환 목록 — 정렬(4.3)·배지 하나·선택 불가 이유(8.4 D-1)·[다른 학원 선택] 조건(D-2)
import { describe, expect, it } from 'vitest';

import { activeAcademy, membership, session } from '../test/session-builder.js';
import {
  academyBadge,
  academyOptions,
  canChooseOtherAcademy,
  unselectableReason,
} from './academy-options.js';

describe('배지·선택 불가 이유 (D-1)', () => {
  it.each([
    // [설명, 소속, 배지, 이유]
    [
      '1 학원 정지(소속 대기여도 학원 상태 먼저)',
      membership({ academyStatus: 'SUSPENDED', memberStatus: 'PENDING', selectable: false }),
      { label: '이용 정지', tone: 'danger' },
      '이용이 정지된 학원이에요',
    ],
    [
      '2 원장 본인의 반려 학원 — 배지 있어도 선택 가능',
      membership({ academyStatus: 'REJECTED' }),
      { label: '반려됨', tone: 'danger' },
      null,
    ],
    [
      '2 원장이 아닌 역할의 반려 학원(방어)',
      membership({ academyStatus: 'REJECTED', role: 'TEACHER', selectable: false }),
      { label: '반려됨', tone: 'danger' },
      '지금은 선택할 수 없는 학원이에요',
    ],
    [
      '3 원장 본인의 승인 대기 학원',
      membership({ academyStatus: 'PENDING' }),
      { label: '승인 대기', tone: 'warning' },
      null,
    ],
    [
      '3 원장이 아닌 역할의 승인 대기 학원(방어)',
      membership({ academyStatus: 'PENDING', role: 'TEACHER', selectable: false }),
      { label: '승인 대기', tone: 'warning' },
      '지금은 선택할 수 없는 학원이에요',
    ],
    [
      '4 강사 소속 승인 대기',
      membership({ role: 'TEACHER', memberStatus: 'PENDING', selectable: false }),
      { label: '승인 대기', tone: 'warning' },
      '승인되면 선택할 수 있어요',
    ],
    ['5 그 밖', membership(), null, null],
    [
      '5인데 서버가 selectable=false(방어) → 일반 문구',
      membership({ selectable: false }),
      null,
      '지금은 선택할 수 없는 학원이에요',
    ],
  ] as const)('%s', (_name, m, badge, reason) => {
    expect(academyBadge(m)).toEqual(badge);
    expect(unselectableReason(m)).toBe(reason);
  });
});

describe('목록 순서 (4.3)', () => {
  const names = (s: ReturnType<typeof session>, product: 'WEB' | 'MOBILE' = 'WEB') =>
    academyOptions(s, product).map((o) => o.membership.academyName);

  const current = membership({ academyId: 5, academyName: '하늘학원' });
  const list = [
    membership({
      academyId: 9,
      academyName: '한빛과학학원',
      memberStatus: 'PENDING',
      selectable: false,
    }),
    membership({ academyId: 7, academyName: '별빛영어교실', role: 'TEACHER' }),
    current,
    membership({
      academyId: 11,
      academyName: '가람국어',
      academyStatus: 'SUSPENDED',
      selectable: false,
    }),
    membership({ academyId: 3, academyName: '다온수학학원' }),
  ];

  it('① 현재 학원 ② 선택 가능 가나다순 ③ 선택 불가 가나다순', () => {
    const s = session({ activeAcademy: activeAcademy({ academyId: 5 }), memberships: list });
    expect(names(s)).toEqual([
      '하늘학원',
      '다온수학학원',
      '별빛영어교실',
      '가람국어',
      '한빛과학학원',
    ]);
    const opts = academyOptions(s, 'WEB');
    expect(opts.map((o) => o.current)).toEqual([true, false, false, false, false]);
    expect(opts[3]).toMatchObject({
      selectable: false,
      badge: { label: '이용 정지', tone: 'danger' },
      disabledReason: '이용이 정지된 학원이에요',
    });
  });

  it('현재 학원이 선택 불가여도 맨 위(상태 화면에서 연 모달)', () => {
    const s = session({ activeAcademy: activeAcademy({ academyId: 9 }), memberships: list });
    expect(names(s)[0]).toBe('한빛과학학원');
    expect(academyOptions(s, 'WEB')[0]).toMatchObject({ current: true, selectable: false });
  });

  it('현재 학원이 목록에 없으면(L-S6d) ✓ 없이 ②부터', () => {
    const s = session({ activeAcademy: activeAcademy({ academyId: 99 }), memberships: list });
    expect(names(s)[0]).toBe('다온수학학원');
    expect(academyOptions(s, 'WEB').some((o) => o.current)).toBe(false);
    expect(names(session({ activeAcademy: null, memberships: list }))[0]).toBe('다온수학학원');
  });

  it('같은 이름은 academyId 순, 같은 학원 중복(잘못된 데이터)은 하나만', () => {
    const s = session({
      activeAcademy: null,
      memberships: [
        membership({ academyId: 8, academyName: '다온' }),
        membership({ academyId: 4, academyName: '다온' }),
        membership({ academyId: 8, academyName: '다온' }),
      ],
    });
    expect(academyOptions(s, 'WEB').map((o) => o.membership.academyId)).toEqual([4, 8]);
  });

  it('이름 속 숫자는 값 순서 (QA I-2)', () => {
    const s = session({
      activeAcademy: null,
      memberships: [
        membership({ academyId: 1, academyName: '다온10관' }),
        membership({ academyId: 2, academyName: '다온2관' }),
      ],
    });
    expect(academyOptions(s, 'WEB').map((o) => o.membership.academyName)).toEqual([
      '다온2관',
      '다온10관',
    ]);
  });

  it('제품 역할이 아니거나 반려·해제 소속은 방어로 뺀다', () => {
    const s = session({
      activeAcademy: null,
      memberships: [
        membership({ academyId: 1, academyName: '가', role: 'PARENT' }),
        membership({
          academyId: 2,
          academyName: '나',
          memberStatus: 'REJECTED',
          selectable: false,
        }),
        membership({ academyId: 3, academyName: '다', memberStatus: 'LEFT', selectable: false }),
        membership({ academyId: 4, academyName: '라', role: 'STUDENT' }),
        membership({ academyId: 5, academyName: '마' }),
      ],
    });
    expect(names(s, 'WEB')).toEqual(['마']);
    expect(names(s, 'MOBILE')).toEqual(['가', '라']);
  });

  it('빈 목록 → 빈 배열', () => {
    expect(academyOptions(session({ activeAcademy: null, memberships: [] }), 'WEB')).toEqual([]);
  });
});

describe('[다른 학원 선택] 표시 조건 (D-2)', () => {
  const active = activeAcademy({ academyId: 3, role: 'TEACHER', memberStatus: 'PENDING' });
  const cur = membership({
    academyId: 3,
    role: 'TEACHER',
    memberStatus: 'PENDING',
    selectable: false,
  });

  it('현재 학원이 아닌 selectable 소속이 있으면 보인다', () => {
    const s = session({ activeAcademy: active, memberships: [cur, membership({ academyId: 7 })] });
    expect(canChooseOtherAcademy(s, 'WEB')).toBe(true);
  });

  it('현재 학원만 selectable이거나 다른 소속이 모두 선택 불가면 숨긴다', () => {
    const onlySelf = session({ activeAcademy: activeAcademy(), memberships: [membership()] });
    expect(canChooseOtherAcademy(onlySelf, 'WEB')).toBe(false);
    const othersBlocked = session({
      activeAcademy: active,
      memberships: [
        cur,
        membership({ academyId: 7, academyStatus: 'SUSPENDED', selectable: false }),
      ],
    });
    expect(canChooseOtherAcademy(othersBlocked, 'WEB')).toBe(false);
  });

  it('L-S6d(현재 학원 목록 밖·activeAcademy null)에서도 다른 selectable 소속이면 보인다', () => {
    const s = session({ activeAcademy: null, memberships: [membership({ academyId: 7 })] });
    expect(canChooseOtherAcademy(s, 'WEB')).toBe(true);
    expect(canChooseOtherAcademy(session({ activeAcademy: null, memberships: [] }), 'WEB')).toBe(
      false,
    );
  });

  it('다른 제품 역할 소속은 세지 않는다', () => {
    const s = session({
      activeAcademy: active,
      memberships: [cur, membership({ academyId: 7, role: 'PARENT' })],
    });
    expect(canChooseOtherAcademy(s, 'WEB')).toBe(false);
    expect(canChooseOtherAcademy(s, 'MOBILE')).toBe(true);
  });

  it('같은 학원 중복(잘못된 데이터)은 목록과 같게 처음 것만 센다 (QA Y-1)', () => {
    const s = session({
      activeAcademy: null,
      memberships: [
        membership({ academyId: 8, selectable: false }),
        membership({ academyId: 8, selectable: true }),
      ],
    });
    expect(academyOptions(s, 'WEB').map((o) => o.selectable)).toEqual([false]);
    expect(canChooseOtherAcademy(s, 'WEB')).toBe(false);
  });
});
