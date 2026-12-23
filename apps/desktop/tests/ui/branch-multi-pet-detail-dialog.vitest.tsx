/** @file 覆盖 PetDetailDialog 的空动作列表、动态解码动作覆盖及下载/取消/切换按钮分支。 */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const createStageMock = vi.fn();
const loadPetAnimationsMock = vi.fn();
const requestPetPerformanceMock = vi.fn();

vi.mock('@zaiji/stage3d', () => ({
  createStagePreviewStage: (...args: unknown[]) => createStageMock(...args),
}));
vi.mock('../../src/features/desktop-pet/services/pet-animations-service', () => ({
  loadPetAnimations: (...args: unknown[]) => loadPetAnimationsMock(...args),
}));
vi.mock('../../src/features/desktop-pet/services/pet-performance-bridge', () => ({
  requestPetPerformance: (...args: unknown[]) => requestPetPerformanceMock(...args),
}));

import { PetDetailDialog } from '../../src/features/desktop-pet/components/PetDetailDialog';
import { getPetCharacter } from '../../src/features/desktop-pet/model/pet-catalog';
import type {
  PetShikigamiEntry,
  PetShikigamiSkin,
} from '../../src/features/desktop-pet/model/pet-shikigami-catalog';

/** 构造测试皮肤。@param id 模型标识。@returns 皮肤条目。 */
function makeSkin(id = 'ootengu'): PetShikigamiSkin {
  return {
    id,
    name: '初始',
    badge: 'SSR',
    description: '介绍',
    portrait: '/ootengu.png',
    version: '1.0.0',
    assetFile: `${id}.zip`,
    sizeBytes: 1024,
    sha256: 'a'.repeat(64),
    actionCount: 1,
    character: getPetCharacter(id),
  };
}

beforeEach(() => {
  createStageMock.mockReset();
  loadPetAnimationsMock.mockReset().mockResolvedValue([]);
  requestPetPerformanceMock.mockReset().mockResolvedValue(undefined);
});

describe('PetDetailDialog 分支覆盖', () => {
  it('覆盖空动作列表、动态解码覆盖选中动作、下载/取消/设为桌宠按钮回调', async () => {
    const skin = makeSkin();
    const entry: PetShikigamiEntry = {
      shikigamiId: '200',
      name: '大天狗',
      rarity: 'SSR',
      avatar: '/ootengu.png',
      skins: [skin],
      hasModel: true,
    };
    const onSelectCharacter = vi.fn().mockResolvedValue(undefined);
    const onDownload = vi.fn().mockResolvedValue(undefined);
    const onCancelDownload = vi.fn().mockResolvedValue(undefined);

    let stageCallbacks:
      | {
          onClipsLoaded?: (c: Array<{ name: string; duration: number }>) => void;
        }
      | undefined;
    createStageMock.mockImplementation((_canvas: unknown, opts: typeof stageCallbacks) => {
      stageCallbacks = opts;
      return {
        playAction: vi.fn().mockReturnValue(true),
        setQuality: vi.fn(),
        resetView: vi.fn(),
        dispose: vi.fn(),
      };
    });

    const view = render(
      <PetDetailDialog
        entry={entry}
        activeId={null}
        petEnabled
        installedMap={{
          ootengu: {
            id: 'ootengu',
            version: '1.0.0',
            sizeBytes: 100,
            sha256: 'a'.repeat(64),
            source: 'github-release',
            installedAt: '2026-01-01',
          },
        }}
        downloadingMap={{}}
        switching={false}
        onSelectCharacter={onSelectCharacter}
        onDownload={onDownload}
        onCancelDownload={onCancelDownload}
        onRemoveModel={vi.fn().mockResolvedValue(true)}
        onClose={vi.fn()}
      />,
    );
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    act(() => {
      stageCallbacks?.onClipsLoaded?.([]);
      stageCallbacks?.onClipsLoaded?.([{ name: 'win', duration: 2 }]);
      stageCallbacks?.onClipsLoaded?.([
        { name: 'win', duration: 2 },
        { name: 'idle', duration: 1 },
      ]);
    });
    fireEvent.click(screen.getByRole('button', { name: /召唤到桌面|设为当前桌崽/ }));
    expect(onSelectCharacter).toHaveBeenCalledWith('ootengu');

    view.rerender(
      <PetDetailDialog
        entry={entry}
        activeId={null}
        petEnabled={false}
        installedMap={{}}
        downloadingMap={{}}
        switching={false}
        onSelectCharacter={onSelectCharacter}
        onDownload={onDownload}
        onCancelDownload={onCancelDownload}
        onRemoveModel={vi.fn().mockResolvedValue(true)}
        onClose={vi.fn()}
      />,
    );
    fireEvent.click(screen.getAllByRole('button', { name: /下载/ })[0]);
    expect(onDownload).toHaveBeenCalledWith(skin);

    view.rerender(
      <PetDetailDialog
        entry={entry}
        activeId={null}
        petEnabled={false}
        installedMap={{}}
        downloadingMap={{
          ootengu: {
            modelId: 'ootengu',
            stage: 'downloading',
            downloadedBytes: 10,
            totalBytes: 100,
          },
        }}
        switching={false}
        onSelectCharacter={onSelectCharacter}
        onDownload={onDownload}
        onCancelDownload={onCancelDownload}
        onRemoveModel={vi.fn().mockResolvedValue(true)}
        onClose={vi.fn()}
      />,
    );
    fireEvent.click(screen.getAllByRole('button', { name: /取消下载/ })[0]);
    expect(onCancelDownload).toHaveBeenCalledWith('ootengu');
  });
});
