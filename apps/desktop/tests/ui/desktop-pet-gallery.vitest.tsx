/** @file 验证桌崽图鉴筛选分页、菜单设置弹框与本地空间/下载源管理弹框全分支。 */
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PetCompanion } from '../../src/features/desktop-pet/components/PetCompanion';
import { DesktopPetPage } from '../../src/features/desktop-pet/DesktopPetPage';
import { useDesktopPet } from '../../src/features/desktop-pet/hooks/useDesktopPet';
import { petCharacters } from '../../src/features/desktop-pet/model/pet-catalog';
import { selectPaginationSize } from './ui-test-helpers';

const native = vi.hoisted(() => ({
  invoke: vi.fn<(cmd: string, args?: Record<string, unknown>) => Promise<unknown>>(),
  listen: vi.fn(async () => () => {}),
}));
vi.mock('@tauri-apps/api/core', () => ({ invoke: native.invoke }));
vi.mock('@tauri-apps/api/event', () => ({ listen: native.listen }));
vi.mock('../../src/features/desktop-pet/components/PetModel', () => ({
  PetModel: () => <canvas />,
}));
vi.mock('@zaiji/stage3d', () => ({
  createStagePreviewStage: vi.fn((_c: HTMLCanvasElement, opts: { onReady?: () => void }) => {
    opts.onReady?.();
    return {
      playAction: vi.fn(() => true),
      setQuality: vi.fn(),
      resetView: vi.fn(),
      dispose: vi.fn(),
    };
  }),
}));

/** 包装真实桌宠开关与图鉴页面。@returns 测试视图。 */
function PageHarness() {
  const pet = useDesktopPet();
  return <DesktopPetPage pet={pet} />;
}

describe('桌崽图鉴、右键菜单配置与本地空间管理', () => {
  beforeEach(() => {
    localStorage.clear();
    native.invoke.mockReset();
    native.invoke.mockResolvedValue(undefined);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('支持稀有度、联动、本地状态筛选、空搜索态、每页条数切换与详情打开', async () => {
    render(<PageHarness />);
    await screen.findByText('已下载 3');
    const statusGroup = screen.getByRole('group', { name: '按本地状态筛选' });
    const rarityGroup = screen.getByRole('group', { name: '按稀有度筛选' });
    fireEvent.click(within(statusGroup).getByRole('button', { name: '已下载 3' }));
    expect(screen.getByText('共 3 位式神')).toBeTruthy();

    fireEvent.click(within(statusGroup).getByRole('button', { name: '全部' }));
    fireEvent.click(within(rarityGroup).getByRole('button', { name: '联动' }));
    expect(screen.queryByRole('button', { name: '查看 大天狗·高天铁羽 详情' })).toBeNull();

    fireEvent.click(within(rarityGroup).getByRole('button', { name: '全部' }));
    selectPaginationSize(8);
    const search = screen.getByRole('searchbox', { name: '搜索式神或皮肤' });
    fireEvent.change(search, { target: { value: '不存在的式神名' } });
    expect(screen.getByText('没有找到符合条件的式神桌崽。')).toBeTruthy();

    fireEvent.change(search, { target: { value: '蝶步韶华' } });
    expect(screen.getByText('共 1 位式神')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '查看 不知火 详情' }));
    expect(await screen.findByRole('dialog', { name: '不知火 · 蝶步韶华' })).toBeTruthy();
  });

  it('右键菜单设置弹框支持显隐、上下移动、恢复默认并实时同步到桌宠右键菜单', async () => {
    render(
      <>
        <PageHarness />
        <PetCompanion character={petCharacters.ootengu} onSelectCharacter={vi.fn()} preview />
      </>,
    );
    fireEvent.click(await screen.findByRole('button', { name: '右键菜单设置' }));
    const dialog = screen.getByRole('dialog', { name: '右键菜单设置' });
    fireEvent.click(within(dialog).getByLabelText('逢魔答题小窗'));
    fireEvent.click(within(dialog).getByRole('button', { name: '上移 形象与模型' }));
    fireEvent.click(within(dialog).getByRole('button', { name: '下移 打开工作台' }));
    fireEvent.click(within(dialog).getByRole('button', { name: '关闭' }));

    fireEvent.contextMenu(screen.getByRole('button', { name: '和大天狗互动' }));
    const labels = screen.getAllByRole('menuitem').map((item) => item.textContent);
    expect(labels).not.toContain('逢魔答题小窗');

    fireEvent.click(screen.getByRole('button', { name: '右键菜单设置' }));
    const resetDialog = screen.getByRole('dialog', { name: '右键菜单设置' });
    fireEvent.click(within(resetDialog).getByRole('button', { name: '恢复默认' }));
    await waitFor(() =>
      expect((within(resetDialog).getByLabelText('逢魔答题小窗') as HTMLInputElement).checked).toBe(
        true,
      ),
    );
  });

  it('本地空间弹框支持导入、删除活跃模型同步清理、清缓存与下载源校验保存', async () => {
    vi.stubGlobal('__TAURI_INTERNALS__', {});
    const devModels = [
      {
        id: 'ootengu',
        version: '1.0.0',
        sizeBytes: 12_000_000,
        sha256: '',
        source: 'local-dev',
        installedAt: '2026-01-01T00:00:00Z',
      },
    ];
    let stagingCalls = 0;
    native.invoke.mockImplementation(async (cmd) => {
      if (cmd === 'list_installed_pet_models') return [];
      if (cmd === 'get_pet_model_storage_dir')
        return { currentDir: 'C:\\default', defaultDir: 'C:\\default', isCustom: false };
      if (cmd === 'import_dev_pet_models') return devModels;
      if (cmd === 'clear_pet_model_staging') {
        stagingCalls += 1;
        if (stagingCalls === 1) return 2_097_152;
        if (stagingCalls === 2) return 0;
        throw new Error('正在导入或迁移桌崽模型');
      }
      if (cmd === 'get_desktop_pet_enabled') return true;
      if (cmd === 'set_desktop_pet_enabled') return false;
      if (cmd === 'get_desktop_pet_character') return 'ootengu';
      if (cmd === 'set_desktop_pet_character') return '';
      if (cmd === 'remove_pet_model') return undefined;
      return undefined;
    });
    render(<PageHarness />);
    await screen.findByText('已下载 0');
    fireEvent.click(screen.getByRole('button', { name: /本地空间/ }));
    const dialog = screen.getByRole('dialog', { name: '本地空间与下载源' });

    fireEvent.click(
      within(dialog).getByRole('button', { name: '从本机测试素材导入现有 3 个式神' }),
    );
    expect(await within(dialog).findByText(/已导入 1 个本地测试 3D 式神模型/)).toBeTruthy();

    fireEvent.click(within(dialog).getByRole('button', { name: '删除' }));
    fireEvent.click(screen.getByRole('button', { name: '确认删除' }));
    await waitFor(() =>
      expect(native.invoke).toHaveBeenCalledWith('remove_pet_model', { modelId: 'ootengu' }),
    );

    fireEvent.click(within(dialog).getByRole('button', { name: '清理残留缓存' }));
    expect(await within(dialog).findByText(/释放 2\.0 MB/)).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: '清理残留缓存' }));
    expect(await within(dialog).findByText('当前没有残留下载缓存。')).toBeTruthy();

    fireEvent.change(within(dialog).getByLabelText('GitHub 仓库（owner/repo）'), {
      target: { value: 'invalid repo!' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: '保存下载源' }));
    expect(await within(dialog).findByRole('alert')).toBeTruthy();

    fireEvent.change(within(dialog).getByLabelText('GitHub 仓库（owner/repo）'), {
      target: { value: 'zaiji-org/pet-models' },
    });
    fireEvent.change(within(dialog).getByLabelText('Release 标签'), {
      target: { value: 'pet-models-v2' },
    });
    fireEvent.change(within(dialog).getByLabelText('镜像加速前缀（可选，留空直连 GitHub）'), {
      target: { value: 'https://ghproxy.net/' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: '保存下载源' }));
    await waitFor(() => expect(within(dialog).getByText('下载源配置已保存。')).toBeTruthy());

    fireEvent.click(within(dialog).getByRole('button', { name: '清理残留缓存' }));
    expect(await within(dialog).findByText(/清理临时缓存失败/)).toBeTruthy();
    expect(within(dialog).queryByText('当前没有残留下载缓存。')).toBeNull();
  });
});
