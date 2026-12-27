// @vitest-environment jsdom
/**
 * @file 批次 5 桌宠生命周期回归测试：覆盖 H-07 StrictMode 监听释放、H-08 同画布热换模与 H-09 穿透复位。
 */
import { act, render, renderHook, waitFor } from '@testing-library/react';
import { StrictMode, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  invoke: vi.fn(),
  watchPos: vi.fn(),
  readPos: vi.fn(),
  subPrec: vi.fn(),
  readPrec: vi.fn(),
  createStage: vi.fn(),
  setModel: vi.fn(),
  disposeStage: vi.fn(),
}));

vi.mock('@tauri-apps/api/core', () => ({
  invoke: (...args: unknown[]) => mocks.invoke(...args),
}));
vi.mock('../../src/features/desktop-pet/services/pet-position-bridge', () => ({
  watchPetPositionConfig: (...args: unknown[]) => mocks.watchPos(...args),
  readPetPositionConfig: () => mocks.readPos(),
  savePetPositionAnchor: vi.fn(),
  savePetRememberPosition: vi.fn(),
  resetPetPositionConfig: vi.fn(),
}));
vi.mock('../../src/features/desktop-pet/services/pet-render-precision-bridge', () => ({
  subscribeDesktopPetRenderPrecision: (...args: unknown[]) => mocks.subPrec(...args),
  readDesktopPetRenderPrecision: () => mocks.readPrec(),
  writeDesktopPetRenderPrecision: vi.fn(),
}));
vi.mock('@zaiji/stage3d', () => ({
  createStagePreviewStage: (...args: unknown[]) => mocks.createStage(...args),
}));

import { PetPreviewCanvas } from '../../src/features/desktop-pet/components/PetPreviewCanvas';
import { usePetPositionConfig } from '../../src/features/desktop-pet/hooks/usePetPositionConfig';
import { usePetRenderPrecision } from '../../src/features/desktop-pet/hooks/usePetRenderPrecision';
import { defaultPetPositionConfig } from '../../src/features/desktop-pet/model/pet-position-config';
import { buildPetShikigamiCatalog } from '../../src/features/desktop-pet/model/pet-shikigami-catalog';
import type { PetScene } from '../../src/features/desktop-pet/renderer/pet-scene';
import { startPetPassthrough } from '../../src/features/desktop-pet/services/pet-passthrough';

const strictWrapper = ({ children }: { children: ReactNode }) => (
  <StrictMode>{children}</StrictMode>
);

describe('Batch 5 — 桌宠 StrictMode 监听、同画布热换模与穿透复位', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Reflect.deleteProperty(window, '__TAURI_INTERNALS__');
    mocks.readPos.mockResolvedValue(defaultPetPositionConfig());
    mocks.readPrec.mockResolvedValue('medium');
    mocks.createStage.mockImplementation(() => ({
      playAction: vi.fn(() => true),
      setModel: mocks.setModel,
      setQuality: vi.fn(),
      resetView: vi.fn(),
      dispose: mocks.disposeStage,
    }));
  });

  afterEach(() => {
    Reflect.deleteProperty(window, '__TAURI_INTERNALS__');
  });

  it('H-07: 快速重挂载或 StrictMode 双挂载下迟到就绪的跨窗口监听必定执行首次 unlisten', async () => {
    let resolveFirstPos!: (fn: () => void) => void;
    const stopPos1 = vi.fn();
    const stopPos2 = vi.fn();
    mocks.watchPos
      .mockImplementationOnce(() => new Promise<() => void>((r) => (resolveFirstPos = r)))
      .mockResolvedValueOnce(stopPos2);

    let resolveFirstPrec!: (fn: () => void) => void;
    const stopPrec1 = vi.fn();
    const stopPrec2 = vi.fn();
    mocks.subPrec
      .mockImplementationOnce(() => new Promise<() => void>((r) => (resolveFirstPrec = r)))
      .mockResolvedValueOnce(stopPrec2);

    const posFirst = renderHook(() => usePetPositionConfig(), { wrapper: strictWrapper });
    const precFirst = renderHook(() => usePetRenderPrecision(), { wrapper: strictWrapper });
    posFirst.unmount();
    precFirst.unmount();

    const posSecond = renderHook(() => usePetPositionConfig(), { wrapper: strictWrapper });
    const precSecond = renderHook(() => usePetRenderPrecision(), { wrapper: strictWrapper });

    await act(async () => {
      resolveFirstPos(stopPos1);
      resolveFirstPrec(stopPrec1);
      await Promise.resolve();
    });
    await waitFor(() => expect(stopPos1).toHaveBeenCalledOnce());
    expect(stopPos2).not.toHaveBeenCalled();
    await waitFor(() => expect(stopPrec1).toHaveBeenCalledOnce());
    expect(stopPrec2).not.toHaveBeenCalled();

    posSecond.unmount();
    precSecond.unmount();
    expect(stopPos2).toHaveBeenCalledOnce();
    expect(stopPrec2).toHaveBeenCalledOnce();
  });

  it('H-08 & H-09: PetPreviewCanvas 切皮同画布热换模零重建；startPetPassthrough 停止时复位穿透', async () => {
    const entries = buildPetShikigamiCatalog().filter((e) => e.hasModel);
    const skinA = entries[0].skins[0];
    const skinB = entries[1].skins[0];

    const view = render(
      <PetPreviewCanvas
        entry={entries[0]}
        skin={skinA}
        installed
        progress={undefined}
        onDownload={vi.fn()}
        onCancelDownload={vi.fn()}
      />,
    );
    await waitFor(() => expect(mocks.createStage).toHaveBeenCalledTimes(1));
    const firstCanvas = view.container.querySelector('canvas');

    view.rerender(
      <PetPreviewCanvas
        entry={entries[1]}
        skin={skinB}
        installed
        progress={undefined}
        onDownload={vi.fn()}
        onCancelDownload={vi.fn()}
      />,
    );
    expect(view.container.querySelector('canvas')).toBe(firstCanvas);
    expect(mocks.createStage).toHaveBeenCalledTimes(1);
    expect(mocks.setModel).toHaveBeenCalledWith(
      expect.objectContaining({ modelUrl: skinB.character.model }),
    );
    expect(mocks.disposeStage).not.toHaveBeenCalled();
    view.unmount();
    expect(mocks.disposeStage).toHaveBeenCalledTimes(1);

    Object.defineProperty(window, '__TAURI_INTERNALS__', { value: {}, configurable: true });
    mocks.invoke.mockImplementation(async (cmd: string) =>
      cmd === 'get_pet_pointer' ? { x: 500, y: 500, pressed: false } : undefined,
    );
    const canvas = document.createElement('canvas');
    canvas.getBoundingClientRect = () => ({ left: 0, top: 0, right: 50, bottom: 50 }) as DOMRect;
    const stop = startPetPassthrough(
      canvas,
      { hitTest: (_x: number, _y: number, cb: (hit: boolean) => void) => cb(false) } as PetScene,
      vi.fn(),
    );
    await waitFor(() =>
      expect(mocks.invoke).toHaveBeenCalledWith('set_pet_passthrough', { ignore: true }),
    );
    stop();
    expect(mocks.invoke).toHaveBeenLastCalledWith('set_pet_passthrough', { ignore: false });
  });
});
