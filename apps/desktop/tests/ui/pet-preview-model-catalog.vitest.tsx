// @vitest-environment jsdom
/** @file 覆盖 PetPreviewCanvas 预览舞台、PetModel 监听与失败回退、以及式神全图鉴扩展合并。 */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createRef } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PetModel } from '../../src/features/desktop-pet/components/PetModel';
import {
  PetPreviewCanvas,
  type PetPreviewHandle,
} from '../../src/features/desktop-pet/components/PetPreviewCanvas';
import { petCharacters } from '../../src/features/desktop-pet/model/pet-catalog';
import {
  buildPetShikigamiCatalog,
  builtinPetSeedCount,
  listAllPetSkins,
  type PetShikigamiEntry,
} from '../../src/features/desktop-pet/model/pet-shikigami-catalog';

const mocks = vi.hoisted(() => ({
  previewOptions: undefined as
    | {
        onReady?: () => void;
        onError?: (reason: string) => void;
        onClipsLoaded?: (clips: unknown[]) => void;
        onActionChange?: (name: string) => void;
      }
    | undefined,
  previewReset: vi.fn(),
  previewPlay: vi.fn(() => true),
  previewDispose: vi.fn(),
  scenePlay: vi.fn(),
  scenePause: vi.fn(),
  sceneInteract: vi.fn(),
  sceneDispose: vi.fn(),
  sceneCallbacks: undefined as { onReady: () => void; onError: (r: string) => void } | undefined,
  watchPerfImpl: vi.fn(),
}));
vi.mock('@zaiji/stage3d', () => ({
  createStagePreviewStage: (_canvas: unknown, opts: typeof mocks.previewOptions) => {
    mocks.previewOptions = opts;
    return {
      playAction: mocks.previewPlay,
      setQuality: vi.fn(),
      resetView: mocks.previewReset,
      dispose: mocks.previewDispose,
    };
  },
}));
vi.mock('../../src/features/desktop-pet/renderer/pet-scene', () => ({
  createPetScene: (_canvas: unknown, onReady: () => void, onError: (r: string) => void) => {
    mocks.sceneCallbacks = { onReady, onError };
    return {
      play: mocks.scenePlay,
      pause: mocks.scenePause,
      interact: mocks.sceneInteract,
      dispose: mocks.sceneDispose,
      hitTest: vi.fn(),
    };
  },
}));
vi.mock('../../src/features/desktop-pet/services/pet-performance-bridge', () => ({
  watchPetPerformance: (...args: unknown[]) => mocks.watchPerfImpl(...args),
}));
vi.mock('../../src/features/desktop-pet/services/pet-passthrough', () => ({
  resetPetPassthrough: vi.fn(),
  startPetPassthrough: () => () => {},
}));

describe('PetPreviewCanvas 未上架/下载中/未下载/3D 预览全分支', () => {
  beforeEach(() => {
    mocks.previewOptions = undefined;
    mocks.previewReset.mockReset();
    mocks.previewPlay.mockClear();
    mocks.previewDispose.mockReset();
  });

  it('覆盖筹备占位、一键下载、下载中取消以及 3D 舞台回调与视角重置', async () => {
    const entries = buildPetShikigamiCatalog();
    const withModel = entries.find((e) => e.hasModel)!;
    const skin = withModel.skins[0];
    const onDownload = vi.fn();
    const onCancel = vi.fn();
    const onClips = vi.fn();
    const onAction = vi.fn();
    const stageRef = createRef<PetPreviewHandle>();

    const baseCanvasProps = {
      entry: withModel,
      installed: false,
      progress: undefined,
      onDownload,
      onCancelDownload: onCancel,
    };
    const { rerender } = render(<PetPreviewCanvas {...baseCanvasProps} skin={undefined} />);
    expect(screen.getByText(/正在筹备中/)).toBeTruthy();

    rerender(<PetPreviewCanvas {...baseCanvasProps} skin={skin} />);
    fireEvent.click(screen.getByRole('button', { name: '一键下载 3D 模型' }));
    expect(onDownload).toHaveBeenCalledWith(skin);

    rerender(
      <PetPreviewCanvas
        {...baseCanvasProps}
        skin={skin}
        progress={{ modelId: skin.id, stage: 'downloading', downloadedBytes: 50, totalBytes: 100 }}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: '取消下载' }));
    expect(onCancel).toHaveBeenCalledWith(skin.id);

    rerender(
      <PetPreviewCanvas
        {...baseCanvasProps}
        skin={skin}
        installed={true}
        stageRef={stageRef}
        onClipsLoaded={onClips}
        onActionChange={onAction}
      />,
    );
    await waitFor(() => expect(mocks.previewOptions).toBeDefined());
    act(() => {
      mocks.previewOptions?.onReady?.();
      mocks.previewOptions?.onClipsLoaded?.([]);
      mocks.previewOptions?.onActionChange?.('idle');
    });
    expect(onClips).toHaveBeenCalledWith([]);
    expect(onAction).toHaveBeenCalledWith('idle');
    expect(stageRef.current?.playAction('idle')).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: '重置视角' }));
    expect(mocks.previewReset).toHaveBeenCalledOnce();

    act(() => mocks.previewOptions?.onError?.('webgl lost'));
    expect((await screen.findByRole('alert')).textContent).toBe('webgl lost');
  });
});

describe('PetModel 动作监听失败、预播与回退立绘，以及式神图鉴扩展合并', () => {
  beforeEach(() => {
    mocks.scenePlay.mockReset();
    mocks.scenePause.mockReset();
    mocks.sceneInteract.mockReset();
    mocks.sceneDispose.mockReset();
    mocks.watchPerfImpl.mockReset();
  });

  it('覆盖动作监听报错与场景初始化失败回退立绘', async () => {
    mocks.watchPerfImpl.mockRejectedValueOnce(new Error('watch denied'));
    const reportError = vi.fn();
    const { rerender } = render(
      <PetModel
        paused={false}
        reaction={0}
        reportError={reportError}
        character={petCharacters.shiranui}
      />,
    );
    await waitFor(() =>
      expect(reportError).toHaveBeenCalledWith(expect.stringContaining('动作监听失败')),
    );
    await waitFor(() => expect(mocks.sceneCallbacks).toBeDefined());
    rerender(
      <PetModel
        paused={true}
        reaction={1}
        reportError={reportError}
        character={petCharacters.shiranui}
      />,
    );
    expect(mocks.scenePause).toHaveBeenCalledWith(true);
    expect(mocks.sceneInteract).toHaveBeenCalledOnce();
    act(() => mocks.sceneCallbacks?.onError('model 404'));
    expect(await screen.findByAltText(/静态立绘/)).toBeTruthy();
  });

  it('buildPetShikigamiCatalog 合并远程自定义新式神并输出皮肤与种子统计', () => {
    const entries: PetShikigamiEntry[] = buildPetShikigamiCatalog({
      version: 1,
      models: [
        {
          id: 'custom-new-hero',
          hero: '测试新式神',
          skin: '典藏',
          rarity: 'UNKNOWN_TIER',
          version: '1.0.0',
          assetFile: 'custom-new-hero.zip',
          sizeBytes: 100,
          sha256: '',
        },
      ],
    });
    expect(entries.some((e) => e.name === '测试新式神' && e.hasModel)).toBe(true);
    expect(listAllPetSkins(entries).length).toBeGreaterThanOrEqual(builtinPetSeedCount() + 1);
  });
});
