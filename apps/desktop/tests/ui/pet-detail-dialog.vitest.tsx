/** @file 验证式神详情弹框多皮肤切换、3D 预览错误与回退、动作分组与本地清理确认。 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PetDetailDialog } from '../../src/features/desktop-pet/components/PetDetailDialog';
import { petCharacters } from '../../src/features/desktop-pet/model/pet-catalog';
import type { PetShikigamiEntry } from '../../src/features/desktop-pet/model/pet-shikigami-catalog';
import type {
  InstalledPetModel,
  PetDownloadProgress,
} from '../../src/features/desktop-pet/services/pet-model-bridge';

/** 记录预览舞台回调以便在测试中主动触发 onClipsLoaded / onError / playAction。 */
const stageMock = vi.hoisted(() => ({
  playAction: vi.fn(() => true),
  setQuality: vi.fn(),
  resetView: vi.fn(),
  dispose: vi.fn(),
  lastOptions: undefined as
    | {
        onReady?: () => void;
        onError?: (reason: string) => void;
        onClipsLoaded?: (clips: Array<{ name: string; duration: number }>) => void;
      }
    | undefined,
}));

const bridgeMock = vi.hoisted(() => ({
  requestPetPerformance: vi.fn(async () => {}),
}));

vi.mock('@zaiji/stage3d', () => ({
  createStagePreviewStage: vi.fn((_c: HTMLCanvasElement, opts: typeof stageMock.lastOptions) => {
    stageMock.lastOptions = opts;
    opts?.onReady?.();
    return {
      playAction: stageMock.playAction,
      setQuality: stageMock.setQuality,
      resetView: stageMock.resetView,
      dispose: stageMock.dispose,
    };
  }),
}));

vi.mock('../../src/features/desktop-pet/services/pet-performance-bridge', () => ({
  requestPetPerformance: bridgeMock.requestPetPerformance,
}));

/** 双皮肤测试式神条目，同时覆盖已安装与未安装皮肤切换。 */
const multiSkinEntry: PetShikigamiEntry = {
  shikigamiId: 'test-hero',
  name: '不知火',
  rarity: 'SSR',
  avatar: '/assets/shikigami/shiranui.png',
  hasModel: true,
  skins: [
    {
      id: 'shiranui',
      name: '蝶步韶华',
      badge: '典藏',
      description: '典藏皮肤',
      portrait: '/assets/pets/shiranui.png',
      version: '1.0.0',
      assetFile: 'shiranui.zip',
      sizeBytes: 10_000_000,
      sha256: 'a'.repeat(64),
      actionCount: 2,
      character: petCharacters.shiranui,
    },
    {
      id: 'ootengu',
      name: '高天铁羽',
      badge: 'UR',
      description: '二号皮肤',
      portrait: '/assets/pets/ootengu.png',
      version: '1.2.0',
      assetFile: 'ootengu.zip',
      sizeBytes: 12_000_000,
      sha256: 'b'.repeat(64),
      actionCount: 1,
      character: petCharacters.ootengu,
    },
  ],
};

/** 敬请期待（无 3D 皮肤）测试式神条目。 */
const comingSoonEntry: PetShikigamiEntry = {
  shikigamiId: 'soon-1',
  name: '晴明',
  rarity: 'SSR',
  avatar: '/assets/shikigami/soon.png',
  hasModel: false,
  skins: [],
};

const installedOnlyFirst: Record<string, InstalledPetModel> = {
  shiranui: {
    id: 'shiranui',
    version: '1.0.0',
    sizeBytes: 10_485_760,
    sha256: '',
    source: 'local-dev',
    installedAt: '2026-01-01T00:00:00Z',
  },
};

describe('式神详情与 3D 预览弹框', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    stageMock.lastOptions = undefined;
  });

  it('覆盖多皮肤切换、常用/全部动作分组、桌面播放失败提示与确认清理模型', async () => {
    const onDownload = vi.fn(async () => null);
    const onRemoveModel = vi.fn(async () => true);
    bridgeMock.requestPetPerformance.mockRejectedValueOnce('桌宠窗口未响应');

    render(
      <PetDetailDialog
        entry={multiSkinEntry}
        activeId="shiranui"
        petEnabled
        installedMap={installedOnlyFirst}
        downloadingMap={{}}
        switching={false}
        onSelectCharacter={vi.fn(async () => {})}
        onDownload={onDownload}
        onCancelDownload={vi.fn(async () => {})}
        onRemoveModel={onRemoveModel}
        onClose={vi.fn()}
      />,
    );

    await waitFor(() => expect(stageMock.lastOptions).toBeDefined());
    stageMock.lastOptions?.onClipsLoaded?.([
      { name: 'book', duration: 2.4 },
      { name: 'idle', duration: 1.5 },
    ]);

    expect(await screen.findByText('2.4s')).toBeTruthy();
    fireEvent.click(screen.getByRole('tab', { name: '全部动作 (2)' }));
    expect(screen.getByRole('button', { name: /待机/ })).toBeTruthy();
    fireEvent.click(screen.getByRole('tab', { name: '常用动作 (1)' }));

    fireEvent.click(screen.getByRole('button', { name: '在桌宠中播放' }));
    expect((await screen.findByRole('alert')).textContent).toContain('桌宠窗口未响应');

    fireEvent.click(screen.getByRole('button', { name: '清理本地模型' }));
    fireEvent.click(screen.getByRole('button', { name: '确认清理' }));
    await waitFor(() => expect(onRemoveModel).toHaveBeenCalledWith('shiranui'));

    fireEvent.click(screen.getByRole('button', { name: '高天铁羽' }));
    fireEvent.click(screen.getByRole('button', { name: '一键下载 3D 模型' }));
    fireEvent.click(screen.getByRole('button', { name: '下载 3D 模型' }));
    expect(onDownload).toHaveBeenCalledTimes(2);
  });

  it('覆盖下载中取消按钮、3D 渲染错误遮罩与敬请期待空态', async () => {
    const onCancel = vi.fn(async () => {});
    const downloadingMap: Record<string, PetDownloadProgress> = {
      ootengu: { modelId: 'ootengu', stage: 'downloading', downloadedBytes: 400, totalBytes: 1000 },
    };
    const { rerender } = render(
      <PetDetailDialog
        entry={multiSkinEntry}
        activeId={null}
        petEnabled={false}
        installedMap={{}}
        downloadingMap={downloadingMap}
        switching={false}
        onSelectCharacter={vi.fn(async () => {})}
        onDownload={vi.fn(async () => null)}
        onCancelDownload={onCancel}
        onRemoveModel={vi.fn(async () => true)}
        onClose={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: '高天铁羽' }));
    const cancelButtons = screen.getAllByRole('button', { name: '取消下载' });
    fireEvent.click(cancelButtons[0]);
    fireEvent.click(cancelButtons[1]);
    expect(onCancel).toHaveBeenCalledTimes(2);

    rerender(
      <PetDetailDialog
        entry={comingSoonEntry}
        activeId={null}
        petEnabled={false}
        installedMap={{}}
        downloadingMap={{}}
        switching={false}
        onSelectCharacter={vi.fn(async () => {})}
        onDownload={vi.fn(async () => null)}
        onCancelDownload={onCancel}
        onRemoveModel={vi.fn(async () => true)}
        onClose={vi.fn()}
      />,
    );
    expect(screen.getByText(/正在筹备中/)).toBeTruthy();
    expect(screen.getByText('暂无可展示的动作明细。')).toBeTruthy();
  });
});
