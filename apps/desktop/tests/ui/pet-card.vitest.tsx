/** @file 验证式神卡片的下载中、未下载、已下载、使用中与敬请期待五态交互。 */
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { PetShikigamiCard } from '../../src/features/desktop-pet/components/PetShikigamiCard';
import { petCharacters } from '../../src/features/desktop-pet/model/pet-catalog';
import type { PetShikigamiEntry } from '../../src/features/desktop-pet/model/pet-shikigami-catalog';

const sampleEntry: PetShikigamiEntry = {
  shikigamiId: 'card-1',
  name: '不知火',
  rarity: 'SSR',
  avatar: '/assets/pets/shiranui.png',
  hasModel: true,
  skins: [
    {
      id: 'shiranui',
      name: '蝶步韶华',
      badge: '典藏',
      description: '',
      portrait: '/assets/pets/shiranui.png',
      version: '1.0.0',
      assetFile: 'shiranui.zip',
      sizeBytes: 9_000_000,
      sha256: '',
      actionCount: 8,
      character: petCharacters.shiranui,
    },
  ],
};

describe('桌崽式神卡片五态展示与操作', () => {
  it('覆盖下载中取消、未下载点击下载、使用中跳转详情与敬请期待态', () => {
    const onDownload = vi.fn();
    const onCancel = vi.fn();
    const onOpen = vi.fn();
    const { rerender } = render(
      <PetShikigamiCard
        entry={sampleEntry}
        activeId={null}
        installedMap={{}}
        downloadingMap={{
          shiranui: {
            modelId: 'shiranui',
            stage: 'downloading',
            downloadedBytes: 300,
            totalBytes: 1000,
          },
        }}
        switching={false}
        onOpenDetail={onOpen}
        onSelectCharacter={vi.fn()}
        onDownload={onDownload}
        onCancelDownload={onCancel}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: '取消下载' }));
    expect(onCancel).toHaveBeenCalledWith('shiranui');

    rerender(
      <PetShikigamiCard
        entry={sampleEntry}
        activeId={null}
        installedMap={{}}
        downloadingMap={{}}
        switching={false}
        onOpenDetail={onOpen}
        onSelectCharacter={vi.fn()}
        onDownload={onDownload}
        onCancelDownload={onCancel}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: '下载' }));
    expect(onDownload).toHaveBeenCalledWith(sampleEntry.skins[0]);

    rerender(
      <PetShikigamiCard
        entry={sampleEntry}
        activeId="shiranui"
        installedMap={{
          shiranui: {
            id: 'shiranui',
            version: '1.0.0',
            sizeBytes: 9_000_000,
            sha256: '',
            source: 'local-dev',
            installedAt: '',
          },
        }}
        downloadingMap={{}}
        switching={false}
        onOpenDetail={onOpen}
        onSelectCharacter={vi.fn()}
        onDownload={onDownload}
        onCancelDownload={onCancel}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: '3D 详情' }));
    expect(onOpen).toHaveBeenCalledWith(sampleEntry);

    rerender(
      <PetShikigamiCard
        entry={{ ...sampleEntry, hasModel: false, skins: [] }}
        activeId={null}
        installedMap={{}}
        downloadingMap={{}}
        switching={false}
        onOpenDetail={onOpen}
        onSelectCharacter={vi.fn()}
        onDownload={onDownload}
        onCancelDownload={onCancel}
      />,
    );
    expect(screen.getAllByText('敬请期待').length).toBeGreaterThanOrEqual(1);
  });
});
