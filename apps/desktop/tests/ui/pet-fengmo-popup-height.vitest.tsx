/** @file 验证逢魔浮窗按内容自然高度动态贴合、超限封顶、清空回缩与相同高度 IPC 去重。 */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { PetFengmoPopup } from '../../src/features/fengmo/components/PetFengmoPopup';
import {
  measurePetFengmoHeight,
  PET_FENGMO_MAX_HEIGHT,
  PET_FENGMO_MIN_HEIGHT,
} from '../../src/features/fengmo/components/usePetFengmoWindow';
import { builtinQuestions } from '../../src/features/fengmo/search';

/** native 模拟 Tauri 原生命令与事件监听通道。 */
const native = vi.hoisted(() => ({
  invoke: vi.fn<(cmd: string, args?: Record<string, unknown>) => Promise<unknown>>(
    async () => undefined,
  ),
  listen: vi.fn(async () => () => undefined),
}));

vi.mock('@tauri-apps/api/core', () => ({ invoke: native.invoke }));
vi.mock('@tauri-apps/api/event', () => ({ listen: native.listen }));

/** 从内置题库选取一条真实题目作为稳定检索样本。 */
const sample = builtinQuestions[0];

/** 受控布局指标：用于驱动模拟的 DOM 高度与 ResizeObserver 回调。 */
interface MockLayoutMetrics {
  /** 气泡根容器 offsetHeight。 */
  popupOffset: number;
  /** 结果列表容器 clientHeight。 */
  bodyClient: number;
  /** 结果列表容器 scrollHeight。 */
  bodyScroll: number;
  /** 最近一次注册的 ResizeObserver 触发函数。 */
  triggerResize: () => void;
}

/**
 * 安装受控的 DOM 高度属性与 ResizeObserver 替身，返回可动态改写的指标与清理句柄。
 * @returns 可变布局指标与清理函数。
 */
function stubPopupLayout(): { metrics: MockLayoutMetrics; restore: () => void } {
  /** resizeCallback 保存最近一个观察器回调以便测试中主动触发重测。 */
  let resizeCallback: (() => void) | null = null;
  const metrics: MockLayoutMetrics = {
    popupOffset: 84,
    bodyClient: 0,
    bodyScroll: 0,
    triggerResize: () => {
      resizeCallback?.();
    },
  };

  /** 最小 ResizeObserver 替身，仅记录回调用于触发重测。 */
  class MockResizeObserver {
    constructor(callback: () => void) {
      resizeCallback = callback;
    }
    observe(): void {}
    disconnect(): void {}
  }

  vi.stubGlobal('ResizeObserver', MockResizeObserver);
  const offsetSpy = vi
    .spyOn(HTMLElement.prototype, 'offsetHeight', 'get')
    .mockImplementation(function (this: HTMLElement) {
      return this.classList.contains('pet-fengmo-popup') ? metrics.popupOffset : 0;
    });
  const clientSpy = vi
    .spyOn(HTMLElement.prototype, 'clientHeight', 'get')
    .mockImplementation(function (this: HTMLElement) {
      return this.classList.contains('pet-fengmo-body') ? metrics.bodyClient : 0;
    });
  const scrollSpy = vi
    .spyOn(HTMLElement.prototype, 'scrollHeight', 'get')
    .mockImplementation(function (this: HTMLElement) {
      if (this.classList.contains('pet-fengmo-body')) return metrics.bodyScroll;
      return this.classList.contains('pet-fengmo-popup') ? metrics.popupOffset : 0;
    });

  return {
    metrics,
    restore: () => {
      offsetSpy.mockRestore();
      clientSpy.mockRestore();
      scrollSpy.mockRestore();
    },
  };
}

beforeEach(() => {
  localStorage.clear();
  native.invoke.mockReset().mockImplementation(async (cmd: string) => {
    if (cmd === 'get_pet_fengmo_follow') return true;
    return undefined;
  });
  native.listen.mockClear();
});

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

it('按自然内容高度贴合 1 条结果、多条结果封顶 324px、清空回缩 86px 并去重 IPC', async () => {
  vi.stubGlobal('__TAURI_INTERNALS__', {});
  const { metrics, restore } = stubPopupLayout();
  /** 提取所有窗口高度同步 IPC 调用记录。 */
  const sizeCalls = () =>
    native.invoke.mock.calls.filter(([cmd]) => cmd === 'set_pet_fengmo_expanded');
  /** 断言最近一次高度同步 IPC 参数。 */
  const expectLastSize = (expanded: boolean, height: number) =>
    waitFor(() =>
      expect(sizeCalls().at(-1)).toEqual(['set_pet_fengmo_expanded', { expanded, height }]),
    );

  try {
    render(<PetFengmoPopup />);
    await waitFor(() =>
      expect(sizeCalls()).toEqual([['set_pet_fengmo_expanded', { expanded: false, height: 86 }]]),
    );

    const input = screen.getByRole('searchbox', { name: '问题关键词' });
    /** 1 条结果：外壳 86 - 主体 3 + 内容 102 = 185px，精确贴合不留白。 */
    metrics.popupOffset = 86;
    metrics.bodyClient = 3;
    metrics.bodyScroll = 102;
    fireEvent.change(input, { target: { value: sample.question } });
    await expectLastSize(true, 185);

    /** 高度未变时再次触发 ResizeObserver 不应产生重复 IPC。 */
    const countBeforeRepeat = sizeCalls().length;
    act(() => metrics.triggerResize());
    expect(sizeCalls()).toHaveLength(countBeforeRepeat);

    /** 多条结果自然高度 520px > 324px，封顶在 324px 并允许内部滚动。 */
    metrics.popupOffset = 185;
    metrics.bodyClient = 102;
    metrics.bodyScroll = 437;
    act(() => metrics.triggerResize());
    await expectLastSize(true, 324);

    /** 从 324px 封顶态收窄检索回到 1 条结果与 0 条结果时，窗口随之回缩贴合不卡死在 324px。 */
    metrics.popupOffset = 185;
    metrics.bodyClient = 102;
    metrics.bodyScroll = 102;
    fireEvent.change(input, { target: { value: sample.question.slice(0, 6) } });
    await expectLastSize(true, 185);

    metrics.popupOffset = 140;
    metrics.bodyClient = 57;
    metrics.bodyScroll = 57;
    fireEvent.change(input, { target: { value: '完全不存在的逢魔关键词xyz' } });
    await expectLastSize(true, 140);

    /** 清空关键词后回缩至收起态最小高度 86px。 */
    metrics.popupOffset = 84;
    fireEvent.change(input, { target: { value: '' } });
    await expectLastSize(false, 86);
  } finally {
    restore();
  }
});

it('measurePetFengmoHeight 在裁切态也能按首子元素亚像素高度向上取整，避免虚滚动条', () => {
  expect(measurePetFengmoHeight(null, null, false)).toBe(PET_FENGMO_MIN_HEIGHT);
  expect(measurePetFengmoHeight(null, null, true)).toBe(PET_FENGMO_MAX_HEIGHT);

  const popupEl = document.createElement('div');
  const bodyEl = document.createElement('main');
  const listEl = document.createElement('ul');
  bodyEl.style.paddingTop = '2px';
  bodyEl.style.paddingBottom = '10px';
  bodyEl.appendChild(listEl);
  Object.defineProperty(popupEl, 'offsetHeight', { value: 86 });
  Object.defineProperty(bodyEl, 'clientHeight', { value: 7 });
  Object.defineProperty(bodyEl, 'scrollHeight', { value: 70 });
  vi.spyOn(popupEl, 'getBoundingClientRect').mockReturnValue({ height: 86 } as DOMRect);
  vi.spyOn(bodyEl, 'getBoundingClientRect').mockReturnValue({ height: 7 } as DOMRect);
  vi.spyOn(listEl, 'getBoundingClientRect').mockReturnValue({ height: 58.3 } as DOMRect);

  /** chrome(79) + child(58.3) + padding(12) = 149.3 → 向上取整为 150px（而非被 scrollHeight 截成 149）。 */
  expect(measurePetFengmoHeight(popupEl, bodyEl, true)).toBe(150);
});
