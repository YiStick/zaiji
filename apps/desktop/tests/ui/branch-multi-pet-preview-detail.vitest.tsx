/** @file 覆盖 PetPreviewCanvas 的未就绪句柄、卸载后回调忽略与 3D 舞台初始化报错分支。 */
import { act, render, screen } from '@testing-library/react';
import { createRef } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const createStageMock = vi.fn();

vi.mock('@zaiji/stage3d', () => ({
  createStagePreviewStage: (...args: unknown[]) => createStageMock(...args),
}));

import {
  PetPreviewCanvas,
  type PetPreviewHandle,
} from '../../src/features/desktop-pet/components/PetPreviewCanvas';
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

/** 构造式神条目。@param skins 皮肤数组。@returns 式神条目。 */
function makeEntry(skins: PetShikigamiSkin[]): PetShikigamiEntry {
  return {
    shikigamiId: '200',
    name: '大天狗',
    rarity: 'SSR',
    avatar: '/ootengu.png',
    skins,
    hasModel: skins.length > 0,
  };
}

beforeEach(() => {
  createStageMock.mockReset();
});

describe('PetPreviewCanvas 分支覆盖', () => {
  it('覆盖句柄未就绪回退、卸载后舞台回调静默忽略与初始化抛错路径', async () => {
    const skin = makeSkin();
    const entry = makeEntry([skin]);
    const ref = createRef<PetPreviewHandle>();
    const onClipsLoaded = vi.fn();
    const onActionChange = vi.fn();
    let stageCallbacks:
      | {
          onReady?: () => void;
          onError?: (r: string) => void;
          onClipsLoaded?: (c: unknown[]) => void;
          onActionChange?: (n: string) => void;
        }
      | undefined;

    createStageMock.mockImplementationOnce((_canvas: unknown, opts: typeof stageCallbacks) => {
      stageCallbacks = opts;
      return {
        playAction: vi.fn().mockReturnValue(true),
        setQuality: vi.fn(),
        resetView: vi.fn(),
        dispose: vi.fn(),
      };
    });

    const view = render(
      <PetPreviewCanvas
        entry={entry}
        skin={skin}
        installed
        progress={undefined}
        stageRef={ref}
        onClipsLoaded={onClipsLoaded}
        onActionChange={onActionChange}
        onDownload={vi.fn()}
        onCancelDownload={vi.fn()}
      />,
    );
    expect(ref.current?.playAction('idle')).toBe(false);
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(ref.current?.playAction('idle')).toBe(true);
    view.unmount();

    act(() => {
      stageCallbacks?.onReady?.();
      stageCallbacks?.onError?.('late-error');
      stageCallbacks?.onClipsLoaded?.([]);
      stageCallbacks?.onActionChange?.('win');
    });
    expect(onClipsLoaded).not.toHaveBeenCalled();
    expect(onActionChange).not.toHaveBeenCalled();

    createStageMock.mockImplementationOnce(() => {
      throw new Error('webgl-blocked');
    });
    render(
      <PetPreviewCanvas
        entry={entry}
        skin={skin}
        installed
        progress={undefined}
        onDownload={vi.fn()}
        onCancelDownload={vi.fn()}
      />,
    );
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(screen.getByRole('alert').textContent).toContain('3D 预览模块加载失败');
  });
});
