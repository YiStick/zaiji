/** @file 覆盖 DesktopPet 与 PetCompanion 的模型缺失关闭、多开报错、键盘菜单与点击交互分支。 */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const usePetCharacterMock = vi.fn();
const writePetEnabledMock = vi.fn();
const runPetMenuActionMock = vi.fn();
const runPetPresetActionMock = vi.fn();
const allowClickMock = vi.fn();
let capturedModelProps: {
  reportError?: (reason: string) => void;
  onReady?: () => void;
} = {};
let capturedMenuProps: {
  onSelectPresetAction?: (action: 'start' | 'close', presetId: string) => void;
} = {};

vi.mock('../../src/features/desktop-pet/hooks/usePetCharacter', () => ({
  usePetCharacter: () => usePetCharacterMock(),
}));
vi.mock('../../src/features/desktop-pet/services/pet-bridge', async (importOriginal) => {
  const original =
    await importOriginal<typeof import('../../src/features/desktop-pet/services/pet-bridge')>();
  return {
    ...original,
    writePetEnabled: (...args: unknown[]) => writePetEnabledMock(...args),
  };
});
vi.mock('../../src/features/desktop-pet/services/pet-menu-actions', async (importOriginal) => {
  const original =
    await importOriginal<
      typeof import('../../src/features/desktop-pet/services/pet-menu-actions')
    >();
  return {
    ...original,
    runPetMenuAction: (...args: unknown[]) => runPetMenuActionMock(...args),
    runPetPresetAction: (...args: unknown[]) => runPetPresetActionMock(...args),
  };
});
vi.mock('../../src/features/desktop-pet/hooks/usePetDrag', () => ({
  usePetDrag: () => ({
    dragging: true,
    offset: { x: 4, y: 8 },
    handlers: {},
    allowClick: () => allowClickMock(),
  }),
}));
vi.mock('../../src/features/desktop-pet/hooks/usePetPresetMenu', () => ({
  usePetPresetFeedback: () => {},
}));
vi.mock('../../src/features/desktop-pet/components/PetModel', () => ({
  PetModel: (props: { reportError?: (reason: string) => void; onReady?: () => void }) => {
    capturedModelProps = props;
    return <div data-testid="mock-pet-model" />;
  },
}));
vi.mock('../../src/features/desktop-pet/components/PetContextMenu', () => ({
  PetContextMenu: (props: {
    onSelectPresetAction?: (action: 'start' | 'close', presetId: string) => void;
  }) => {
    capturedMenuProps = props;
    return <div data-testid="mock-pet-menu" />;
  },
}));

import { DesktopPet } from '../../src/features/desktop-pet/DesktopPet';
import { PetCompanion } from '../../src/features/desktop-pet/components/PetCompanion';
import { getPetCharacter } from '../../src/features/desktop-pet/model/pet-catalog';

beforeEach(() => {
  vi.useFakeTimers();
  usePetCharacterMock.mockReset();
  writePetEnabledMock.mockReset().mockResolvedValue(false);
  runPetMenuActionMock.mockReset().mockResolvedValue(undefined);
  runPetPresetActionMock.mockReset().mockResolvedValue(undefined);
  allowClickMock.mockReset().mockReturnValue(false);
  capturedModelProps = {};
  capturedMenuProps = {};
});

afterEach(() => {
  vi.useRealTimers();
});

describe('DesktopPet 分支覆盖', () => {
  it('覆盖就绪但无角色时自动关闭、重复触发防重入与预览态兜底提示', () => {
    usePetCharacterMock.mockReturnValue({
      ready: true,
      hasCharacter: false,
      character: null,
      error: '',
      busy: false,
      select: vi.fn(),
    });
    const view = render(<DesktopPet preview />);
    expect(writePetEnabledMock).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('alert').textContent).toContain('当前桌崽模型数据缺失');

    usePetCharacterMock.mockReturnValue({
      ready: true,
      hasCharacter: false,
      character: null,
      error: '自定义加载报错',
      busy: false,
      select: vi.fn(),
    });
    view.rerender(<DesktopPet />);
    expect(writePetEnabledMock).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('alert').textContent).toBe('自定义加载报错');
  });

  it('覆盖模型缺失回调触发 closeSafely 幂等保护', () => {
    const char = getPetCharacter('ootengu');
    usePetCharacterMock.mockReturnValue({
      ready: true,
      hasCharacter: true,
      character: char,
      error: '',
      busy: false,
      select: vi.fn(),
    });
    render(<DesktopPet />);
    act(() => {
      capturedModelProps.reportError?.('404 not found');
      capturedModelProps.reportError?.('404 not found');
    });
    expect(writePetEnabledMock).toHaveBeenCalledTimes(1);
  });
});

describe('PetCompanion 分支覆盖', () => {
  it('覆盖无 onMissingModel 兜底关闭、普通错误展示、气泡定时清理、键盘菜单与多开失败', async () => {
    const char = getPetCharacter('ootengu');
    render(<PetCompanion character={char} preview onSelectCharacter={vi.fn()} />);

    act(() => {
      capturedModelProps.onReady?.();
    });
    const btn = screen.getByRole('button', { name: `和${char.hero}互动` });
    fireEvent.click(btn, { detail: 0 });
    expect(screen.getByRole('status')).toBeTruthy();
    act(() => {
      vi.advanceTimersByTime(4600);
    });
    expect(screen.queryByRole('status')).toBeNull();

    fireEvent.keyDown(btn, { key: 'Enter' });
    expect(screen.queryByTestId('mock-pet-menu')).toBeNull();
    fireEvent.keyDown(btn, { key: 'F10', shiftKey: true });
    expect(screen.getByTestId('mock-pet-menu')).toBeTruthy();

    runPetPresetActionMock.mockRejectedValueOnce(new Error('方案忙'));
    await act(async () => {
      capturedMenuProps.onSelectPresetAction?.('start', 'p1');
      await Promise.resolve();
    });
    expect(screen.getByRole('alert').textContent).toContain('多开操作失败');

    act(() => {
      capturedModelProps.reportError?.('普通渲染错误');
    });
    expect(screen.getByRole('alert').textContent).toBe('普通渲染错误');

    act(() => {
      capturedModelProps.reportError?.('404 model missing');
      capturedModelProps.reportError?.('404 model missing');
    });
    expect(writePetEnabledMock).toHaveBeenCalledTimes(1);
  });
});
