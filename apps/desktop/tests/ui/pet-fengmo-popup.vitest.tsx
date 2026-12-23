/** @file 验证极简透明逢魔浮窗：自动收起展开、三档透明度持久化、跟随开关、问/答切换、整卡复制与 Esc 关闭。 */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { PetFengmoPopup } from '../../src/features/fengmo/components/PetFengmoPopup';
import { PET_FENGMO_OPACITY_KEY } from '../../src/features/fengmo/components/usePetFengmoWindow';
import { builtinQuestions } from '../../src/features/fengmo/search';

/** native 模拟 Tauri 命令与原生聚焦事件通道。 */
const native = vi.hoisted(() => ({
  invoke: vi.fn<(cmd: string, args?: Record<string, unknown>) => Promise<unknown>>(
    async () => undefined,
  ),
  listen: vi.fn(),
  focusHandler: null as (() => void) | null,
}));

vi.mock('@tauri-apps/api/core', () => ({ invoke: native.invoke }));
vi.mock('@tauri-apps/api/event', () => ({ listen: native.listen }));

/** 从内置题库选取一条真实题目作为稳定检索样本。 */
const sample = builtinQuestions[0];
const sampleAnswer = sample.variants[0].answer;
const sampleKeyword = sample.question.slice(0, 4);

beforeEach(() => {
  localStorage.clear();
  native.invoke.mockReset().mockImplementation(async (cmd: string, args) => {
    if (cmd === 'get_pet_fengmo_follow') return true;
    if (cmd === 'set_pet_fengmo_follow') return Boolean(args?.follow);
    return undefined;
  });
  native.focusHandler = null;
  native.listen.mockReset().mockImplementation(async (event: string, handler: () => void) => {
    if (event === 'pet-fengmo-focus') native.focusHandler = handler;
    return () => {
      native.focusHandler = null;
    };
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

it('默认收起不渲染结果区；支持单行问/答切换、内嵌清空与点击整张卡片复制答案', async () => {
  const writeText = vi.fn(async () => undefined);
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText },
  });
  render(<PetFengmoPopup />);

  /** 空输入默认收起：无主体列表与内嵌清空按钮，自动聚焦搜索框。 */
  expect(screen.queryByRole('main')).toBeNull();
  expect(screen.queryByRole('button', { name: '清空关键词' })).toBeNull();
  const input = screen.getByRole('searchbox', { name: '问题关键词' });
  expect(document.activeElement).toBe(input);

  /** 输入关键词后展开结果列表，点击整张卡片直接复制答案。 */
  fireEvent.change(input, { target: { value: sampleKeyword } });
  expect(screen.getByRole('main')).toBeTruthy();
  expect(screen.getByText(sample.question)).toBeTruthy();
  const cardButton = screen.getAllByRole('button', { name: `复制答案：${sampleAnswer}` })[0];
  fireEvent.click(cardButton);
  await waitFor(() => expect(writeText).toHaveBeenCalledWith(sampleAnswer));
  expect(cardButton.textContent).toContain('已复制');

  /** 切换至「答」模式检索命中同一题干，点内嵌 × 清空后回到收起态。 */
  fireEvent.click(screen.getByRole('radio', { name: '答' }));
  const answerInput = screen.getByRole('searchbox', { name: '答案关键词' });
  fireEvent.change(answerInput, { target: { value: sampleAnswer } });
  expect(screen.getByText(sample.question)).toBeTruthy();

  fireEvent.click(screen.getByRole('button', { name: '清空关键词' }));
  expect((answerInput as HTMLInputElement).value).toBe('');
  expect(screen.queryByRole('main')).toBeNull();
});

it('支持三档透明度循环切换并持久化到 localStorage', () => {
  const { container, unmount } = render(<PetFengmoPopup />);
  const popup = container.querySelector('.pet-fengmo-popup');
  expect(popup?.getAttribute('data-opacity')).toBe('medium');

  fireEvent.click(screen.getByRole('button', { name: /切换透明度/ }));
  expect(popup?.getAttribute('data-opacity')).toBe('light');
  expect(screen.getByRole('button', { name: /切换透明度/ }).textContent).toBe('轻透');
  expect(localStorage.getItem(PET_FENGMO_OPACITY_KEY)).toBe('light');

  fireEvent.click(screen.getByRole('button', { name: /切换透明度/ }));
  expect(popup?.getAttribute('data-opacity')).toBe('solid');
  expect(screen.getByRole('button', { name: /切换透明度/ }).textContent).toBe('清晰');
  expect(localStorage.getItem(PET_FENGMO_OPACITY_KEY)).toBe('solid');

  /** 重新挂载后应自动恢复已持久化的清晰档位。 */
  unmount();
  const remounted = render(<PetFengmoPopup />);
  expect(remounted.container.querySelector('.pet-fengmo-popup')?.getAttribute('data-opacity')).toBe(
    'solid',
  );
});

it('桌面端自动联动收起/展开、跟随桌崽开关、Esc 关闭与原生唤起聚焦', async () => {
  vi.stubGlobal('__TAURI_INTERNALS__', {});
  render(<PetFengmoPopup />);

  await waitFor(() =>
    expect(native.invoke).toHaveBeenCalledWith('set_pet_fengmo_expanded', {
      expanded: false,
      height: 86,
    }),
  );
  await waitFor(() => expect(native.invoke).toHaveBeenCalledWith('get_pet_fengmo_follow'));

  /** 输入关键词自动通知后端展开，清空后自动通知后端收起。 */
  const input = screen.getByRole('searchbox', { name: '问题关键词' });
  fireEvent.change(input, { target: { value: sampleKeyword } });
  await waitFor(() =>
    expect(native.invoke).toHaveBeenCalledWith('set_pet_fengmo_expanded', {
      expanded: true,
      height: 324,
    }),
  );
  fireEvent.change(input, { target: { value: '   ' } });
  await waitFor(() =>
    expect(native.invoke).toHaveBeenLastCalledWith('set_pet_fengmo_expanded', {
      expanded: false,
      height: 86,
    }),
  );

  /** 切换跟随开关调用 set_pet_fengmo_follow 并同步按钮状态文案。 */
  const followBtn = screen.getByRole('button', { name: /跟随桌崽/ });
  expect(followBtn.getAttribute('aria-pressed')).toBe('true');
  fireEvent.click(followBtn);
  await waitFor(() =>
    expect(native.invoke).toHaveBeenCalledWith('set_pet_fengmo_follow', { follow: false }),
  );
  expect(screen.getByRole('button', { name: /固定位置/ }).textContent).toBe('已定');

  /** 原生唤起聚焦事件与 Esc / 关闭按钮。 */
  const closeButton = screen.getByRole('button', { name: '关闭逢魔答题' });
  closeButton.focus();
  await waitFor(() => expect(native.focusHandler).not.toBeNull());
  act(() => {
    native.focusHandler?.();
  });
  expect(document.activeElement).toBe(input);

  fireEvent.keyDown(window, { key: 'Escape' });
  await waitFor(() => expect(native.invoke).toHaveBeenCalledWith('close_pet_fengmo'));
  fireEvent.click(closeButton);
  await waitFor(() =>
    expect(native.invoke.mock.calls.filter(([cmd]) => cmd === 'close_pet_fengmo')).toHaveLength(2),
  );
});
