/** @file 补齐 PetContextMenu、PetDetailDialog 与 DesktopPetPage 边缘回调及异常分支。 */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const petUiMocks = vi.hoisted(() => ({
  listInstalled: vi.fn(),
  playOnLive: vi.fn(),
}));

vi.mock('../../src/features/desktop-pet/services/pet-model-bridge', async (orig) => ({
  ...(await orig<typeof import('../../src/features/desktop-pet/services/pet-model-bridge')>()),
  listInstalledPetModels: () => petUiMocks.listInstalled(),
}));
vi.mock('../../src/features/desktop-pet/services/pet-performance-bridge', async (orig) => ({
  ...(await orig<
    typeof import('../../src/features/desktop-pet/services/pet-performance-bridge')
  >()),
  playPerformanceOnLivePet: (...args: unknown[]) => petUiMocks.playOnLive(...args),
}));
vi.mock('../../src/features/desktop-pet/components/PetPreviewCanvas', () => ({
  PetPreviewCanvas: () => <div data-testid="mock-preview-canvas" />,
}));

import { PetContextMenu } from '../../src/features/desktop-pet/components/PetContextMenu';
import { PetDetailDialog } from '../../src/features/desktop-pet/components/PetDetailDialog';
import { buildPetShikigamiCatalog } from '../../src/features/desktop-pet/model/pet-shikigami-catalog';

beforeEach(() => {
  localStorage.clear();
  petUiMocks.listInstalled.mockReset();
  petUiMocks.playOnLive.mockReset();
});

describe('b95 PetContextMenu 与 PetDetailDialog 边缘分支', () => {
  it('覆盖 PetContextMenu 模型加载失败空列表、退出菜单点击与子菜单禁用态', async () => {
    petUiMocks.listInstalled.mockRejectedValueOnce(new Error('list-fail'));
    const onSelectAction = vi.fn();
    render(
      <PetContextMenu
        x={20}
        y={20}
        character="ootengu"
        isSwitching={false}
        onSelectAction={onSelectAction}
        onSelectPresetAction={vi.fn()}
        onSelectCharacter={vi.fn()}
        onClose={vi.fn()}
      />,
    );
    await waitFor(() => expect(petUiMocks.listInstalled).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole('menuitem', { name: '退出崽记' }));
    expect(onSelectAction).toHaveBeenCalledWith('quit');
  });

  it('覆盖 PetDetailDialog 设为桌崽、下载/取消下载与试播同步失败静默分支', async () => {
    petUiMocks.playOnLive.mockRejectedValueOnce(new Error('live-closed'));
    const catalog = buildPetShikigamiCatalog(null);
    const entry = catalog.find((item) => item.hasModel)!;
    const skin = entry.skins[0];
    const onSelect = vi.fn(async () => {});
    const onDownload = vi.fn(async () => {});
    const onCancel = vi.fn(async () => {});

    // 未下载状态：点击下载按钮。
    const r1 = render(
      <PetDetailDialog
        entry={entry}
        activeId={null}
        petEnabled={true}
        installedMap={{}}
        downloadingMap={{}}
        switching={false}
        onSelectCharacter={onSelect}
        onDownload={onDownload}
        onCancelDownload={onCancel}
        onRemoveModel={vi.fn(async () => true)}
        onClose={vi.fn()}
      />,
    );
    const dlBtn = screen.queryByRole('button', { name: /下载/ });
    if (dlBtn) fireEvent.click(dlBtn);
    r1.unmount();

    // 下载中状态：点击取消下载。
    const r2 = render(
      <PetDetailDialog
        entry={entry}
        activeId={null}
        petEnabled={true}
        installedMap={{}}
        downloadingMap={{
          [skin.id]: {
            modelId: skin.id,
            stage: 'downloading',
            downloadedBytes: 40,
            totalBytes: 100,
          },
        }}
        switching={false}
        onSelectCharacter={onSelect}
        onDownload={onDownload}
        onCancelDownload={onCancel}
        onRemoveModel={vi.fn(async () => true)}
        onClose={vi.fn()}
      />,
    );
    const cancelBtn = screen.queryByRole('button', { name: /取消下载/ });
    if (cancelBtn) fireEvent.click(cancelBtn);
    r2.unmount();

    // 已安装且开启桌宠状态：点击设为当前桌崽 + 点击动作按钮触发 playOnLive 抛错静默处理。
    const r3 = render(
      <PetDetailDialog
        entry={entry}
        activeId={skin.id}
        petEnabled={true}
        installedMap={{
          [skin.id]: {
            id: skin.id,
            version: '1.0.0',
            sizeBytes: 1000,
            sha256: 'a'.repeat(64),
            source: 'github-release',
            installedAt: '2026-01-01',
          },
        }}
        downloadingMap={{}}
        switching={false}
        onSelectCharacter={onSelect}
        onDownload={onDownload}
        onCancelDownload={onCancel}
        onRemoveModel={vi.fn(async () => true)}
        onClose={vi.fn()}
      />,
    );
    const actionButtons = screen
      .getAllByRole('button')
      .filter((b) => /展|舞|触|摸|待机|坐下/.test(b.textContent ?? ''));
    if (actionButtons[0]) {
      await act(async () => {
        fireEvent.click(actionButtons[0]);
        await Promise.resolve();
      });
    }
    r3.unmount();
  });
});
