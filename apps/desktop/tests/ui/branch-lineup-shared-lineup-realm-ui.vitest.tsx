/** @file 覆盖 useLineupDialogs 与 renderGuideCardCanvas 的全部边界与回退分支。 */
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useLineupDialogs } from '../../src/features/lineup-configurations/hooks/useLineupDialogs';
import { createEmptyLineupDocument } from '../../src/features/lineup-configurations/model/lineup-constants';
import type { ShikigamiSlotConfig } from '../../src/features/lineup-configurations/model/lineup-types';
import { renderGuideCardCanvas } from '../../src/features/lineup-configurations/utils/lineup-export-canvas';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('阵容弹窗 Hook 与一图流导出画布分支覆盖', () => {
  it('useLineupDialogs 覆盖空选择保护、契灵清零、主/副/三套与更换式神异步校验', async () => {
    const doc = createEmptyLineupDocument('dlg', '弹窗测试');
    let slots = [...doc.variants[0].slots];
    slots[0] = { ...slots[0], heroId: 591, aiSkill: 's4' };
    const updateSlot = vi.fn(
      (slotId: string, updater: (prev: ShikigamiSlotConfig) => ShikigamiSlotConfig) => {
        slots = slots.map((s) => (s.id === slotId ? updater(s) : s));
      },
    );
    const updateOnmyoji = vi.fn();
    const showToast = vi.fn();

    const { result } = renderHook(() =>
      useLineupDialogs({
        activeVariant: { ...doc.variants[0], slots },
        updateSlot,
        updateOnmyoji,
        updateActiveVariant: vi.fn(),
        showToast,
      }),
    );

    act(() => result.current.applyPickedAsset('123'));
    expect(updateSlot).not.toHaveBeenCalled();

    act(() => result.current.openHunlingPicker());
    act(() => result.current.applyPickedAsset('0'));
    expect(updateOnmyoji).toHaveBeenCalled();

    act(() => result.current.openSoulPicker('slot-1', 'mainSet'));
    act(() => result.current.applyPickedAsset('300010'));
    act(() => result.current.openSoulPicker('slot-1', 'subSet'));
    act(() => result.current.applyPickedAsset('300050'));
    act(() => result.current.openSoulPicker('slot-1', 'thirdSet'));
    act(() => result.current.applyPickedAsset('300019'));
    act(() => result.current.openHeroPicker('slot-1', 'subHero'));
    act(() => result.current.applyPickedAsset('0'));

    act(() => result.current.openHeroPicker('slot-1', 'mainHero'));
    act(() => result.current.applyPickedAsset('579'));
    await waitFor(() => expect(slots[0].aiSkill).toBe('auto'));

    vi.stubGlobal('navigator', {
      ...navigator,
      clipboard: { writeText: vi.fn().mockRejectedValue(new Error('denied')) },
    });
    act(() => result.current.handleCopyText('abc', '测试'));
    expect(showToast).toHaveBeenCalledWith('已复制测试');
    vi.unstubAllGlobals();
  });

  it('renderGuideCardCanvas 覆盖空上下文早退、全关开关与空白标题/作者/短码/标记回退', async () => {
    class InstantImage {
      onerror: (() => void) | null = null;
      set src(_value: string) {
        queueMicrotask(() => this.onerror?.());
      }
    }
    vi.stubGlobal('Image', InstantImage);
    const doc = { ...createEmptyLineupDocument('exp', ''), author: '' };
    const variant = {
      ...doc.variants[0],
      officialShortCode: '',
      flowSteps: [
        {
          id: 'f1',
          wave: 'P1',
          actorSlotId: 'slot-1',
          action: '开大',
          targetMark: '',
          condition: '',
          detail: '收尾',
        },
      ],
    };
    const canvas = document.createElement('canvas');
    vi.spyOn(canvas, 'getContext').mockReturnValueOnce(null);
    await renderGuideCardCanvas(canvas, doc, variant, [], '#TA#abc', 'dream', {
      showSpeed: false,
      showFlow: false,
      showCodes: false,
      watermark: '',
      watermarkOpacity: 0,
    });

    const ctxStub = {
      scale: vi.fn(),
      fillRect: vi.fn(),
      rect: vi.fn(),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      quadraticCurveTo: vi.fn(),
      closePath: vi.fn(),
      fill: vi.fn(),
      stroke: vi.fn(),
      fillText: vi.fn(),
      save: vi.fn(),
      restore: vi.fn(),
      translate: vi.fn(),
      rotate: vi.fn(),
      arc: vi.fn(),
      clip: vi.fn(),
      drawImage: vi.fn(),
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 1,
      font: '',
      textAlign: 'left',
      globalAlpha: 1,
    } as unknown as CanvasRenderingContext2D;
    vi.spyOn(canvas, 'getContext').mockReturnValue(ctxStub);
    await renderGuideCardCanvas(
      canvas,
      doc,
      variant,
      [
        {
          slotId: 'slot-1',
          entityId: 591,
          label: '雪御前',
          sortSpeed: 128,
          minSpeed: null,
          maxSpeed: 135,
          isOnmyoji: false,
          hasConflict: false,
        },
      ],
      '#TA#abc',
      'night',
      { showSpeed: true, showFlow: true, showCodes: true, watermark: '水印', watermarkOpacity: 10 },
    );
    expect(ctxStub.fillText).toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});
