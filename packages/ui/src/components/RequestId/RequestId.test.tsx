// 요청 ID 표시·복사 (design-system 7.15.1)
import { act, render, screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { UiProvider } from '../../provider/UiProvider.tsx';
import { REQUEST_ID_COPIED_MS, RequestId } from './RequestId.tsx';

const ID = '0193a6f2-8c1e-7b3a-9d41-5f2e8a7c1b20';

function setClipboard(writeText: ((text: string) => Promise<void>) | undefined) {
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: writeText ? { writeText } : undefined,
  });
}

afterEach(() => {
  vi.useRealTimers();
  setClipboard(undefined);
});

describe('RequestId', () => {
  it('앞 8자리만 보이고 [복사] 버튼 이름은 "요청 ID 복사"', () => {
    render(<RequestId requestId={ID} />);
    expect(screen.getByText('0193a6f2')).toBeInTheDocument();
    expect(screen.queryByText(ID)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '요청 ID 복사' })).toBeInTheDocument();
  });

  it('복사는 전체 ID, 성공하면 2초 동안 "복사됨" + 스크린리더 안내 후 원래대로', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    // user-event setup()이 navigator.clipboard를 자체 스텁으로 바꾸므로 그 뒤에 설정한다
    const writeText = vi.fn(async (_text: string) => {});
    setClipboard(writeText);
    render(<RequestId requestId={ID} />);

    await user.click(screen.getByRole('button', { name: '요청 ID 복사' }));
    expect(writeText).toHaveBeenCalledWith(ID);
    expect(screen.getByText('복사됨')).toBeInTheDocument();
    await act(async () => {
      vi.advanceTimersByTime(60);
    });
    expect(screen.getByRole('status')).toHaveTextContent('요청 ID를 복사했어요');
    await act(async () => {
      vi.advanceTimersByTime(REQUEST_ID_COPIED_MS);
    });
    expect(screen.getByText('복사')).toBeInTheDocument();
  });

  it('클립보드를 쓸 수 없으면 안내 + 전체 ID를 글자로 보여준다', async () => {
    const user = userEvent.setup();
    setClipboard(async () => {
      throw new Error('denied');
    });
    render(
      <UiProvider product="mobile">
        <RequestId requestId={ID} placement="banner" />
      </UiProvider>,
    );
    // 실패 안내 영역은 처음부터 비어 있는 채로 있다 (QA B-14)
    const region = screen.getByRole('alert');
    expect(region).toBeEmptyDOMElement();
    await user.click(screen.getByRole('button', { name: '요청 ID 복사' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toBe(region);
    expect(alert).toHaveTextContent('복사하지 못했어요. 아래 요청 ID를 직접 복사해 주세요.');
    expect(alert).toHaveTextContent(ID);
  });

  it('클립보드 API가 아예 없어도 실패 안내로 처리한다', async () => {
    const user = userEvent.setup();
    setClipboard(undefined);
    render(<RequestId requestId={ID} />);
    await user.click(screen.getByRole('button', { name: '요청 ID 복사' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(ID);
  });
});
