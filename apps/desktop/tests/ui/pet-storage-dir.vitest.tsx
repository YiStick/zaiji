/** @file 验证本地空间弹框的模型存储目录展示、自定义更改自动迁移、恢复默认与下载锁定态。 */
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PetStorageDirSection } from '../../src/features/desktop-pet/components/PetStorageDirSection';
import { DesktopPetPage } from '../../src/features/desktop-pet/DesktopPetPage';
import { useDesktopPet } from '../../src/features/desktop-pet/hooks/useDesktopPet';

const native = vi.hoisted(() => ({
  invoke: vi.fn<(cmd: string, args?: Record<string, unknown>) => Promise<unknown>>(),
  listen: vi.fn(async () => () => {}),
}));
vi.mock('@tauri-apps/api/core', () => ({ invoke: native.invoke }));
vi.mock('@tauri-apps/api/event', () => ({ listen: native.listen }));

/** 包装真实桌宠开关与图鉴页面。@returns 测试视图。 */
function Harness() {
  const pet = useDesktopPet();
  return <DesktopPetPage pet={pet} />;
}

describe('模型自定义存储目录与自动迁移 UI', () => {
  beforeEach(() => {
    localStorage.clear();
    native.invoke.mockReset();
  });
  afterEach(() => vi.unstubAllGlobals());

  it('展示默认路径、支持更改目录自动迁移并展示结果，再支持恢复默认目录迁回', async () => {
    vi.stubGlobal('__TAURI_INTERNALS__', {});
    const defaultDir = 'C:\\Users\\test\\AppData\\Roaming\\zaiji\\pet-models';
    const customDir = 'D:\\ZaijiModels';
    native.invoke.mockImplementation(async (cmd, args) => {
      if (cmd === 'list_installed_pet_models') return [];
      if (cmd === 'get_desktop_pet_enabled') return false;
      if (cmd === 'get_desktop_pet_character') return '';
      if (cmd === 'get_pet_model_storage_dir') {
        return { currentDir: defaultDir, defaultDir, isCustom: false };
      }
      if (cmd === 'choose_pet_model_storage_dir') return customDir;
      if (cmd === 'set_pet_model_storage_dir') {
        if (args?.targetDir === null) {
          return {
            currentDir: defaultDir,
            defaultDir,
            isCustom: false,
            migratedCount: 2,
            migratedBytes: 22 * 1024 * 1024,
          };
        }
        return {
          currentDir: customDir,
          defaultDir,
          isCustom: true,
          migratedCount: 2,
          migratedBytes: 22 * 1024 * 1024,
        };
      }
      return undefined;
    });

    render(<Harness />);
    fireEvent.click(await screen.findByRole('button', { name: /本地空间/ }));
    const dialog = screen.getByRole('dialog', { name: '本地空间与下载源' });
    const dirSection = within(dialog).getByRole('region', { name: '模型存储目录' });

    expect(await within(dirSection).findByText(defaultDir)).toBeTruthy();
    expect(within(dirSection).getByText('默认目录')).toBeTruthy();
    expect(within(dirSection).queryByRole('button', { name: '恢复默认目录' })).toBeNull();

    fireEvent.click(within(dirSection).getByRole('button', { name: '更改目录并自动迁移' }));
    await waitFor(() =>
      expect(native.invoke).toHaveBeenCalledWith('set_pet_model_storage_dir', {
        targetDir: customDir,
      }),
    );
    expect(await within(dirSection).findByText('自定义目录')).toBeTruthy();
    expect(within(dirSection).getByText(customDir)).toBeTruthy();
    expect(within(dirSection).getByText(/已切换存储目录并迁移 2 个模型/)).toBeTruthy();

    fireEvent.click(within(dirSection).getByRole('button', { name: '恢复默认目录' }));
    await waitFor(() =>
      expect(native.invoke).toHaveBeenCalledWith('set_pet_model_storage_dir', {
        targetDir: null,
      }),
    );
    expect(await within(dirSection).findByText('默认目录')).toBeTruthy();
    expect(within(dirSection).getByText(/已恢复默认目录并迁回 2 个模型/)).toBeTruthy();
  });

  it('目录迁移被后端拒绝时，在当前打开的存储弹框内直接展示可见错误提示', async () => {
    vi.stubGlobal('__TAURI_INTERNALS__', {});
    const defaultDir = 'C:\\Users\\test\\AppData\\Roaming\\zaiji\\pet-models';
    native.invoke.mockImplementation(async (cmd) => {
      if (cmd === 'list_installed_pet_models') return [];
      if (cmd === 'get_desktop_pet_enabled') return false;
      if (cmd === 'get_desktop_pet_character') return '';
      if (cmd === 'get_pet_model_storage_dir') {
        return { currentDir: defaultDir, defaultDir, isCustom: false };
      }
      if (cmd === 'choose_pet_model_storage_dir') return `${defaultDir}\\sub`;
      if (cmd === 'set_pet_model_storage_dir') {
        throw new Error('不能选择当前目录的子目录作为新存储位置');
      }
      return undefined;
    });

    render(<Harness />);
    fireEvent.click(await screen.findByRole('button', { name: /本地空间/ }));
    const dialog = screen.getByRole('dialog', { name: '本地空间与下载源' });
    await within(dialog).findByText(defaultDir);
    fireEvent.click(within(dialog).getByRole('button', { name: '更改目录并自动迁移' }));
    const alert = await within(dialog).findByRole('alert');
    expect(alert.textContent).toContain('不能选择当前目录的子目录作为新存储位置');
  });

  it('存在活跃下载任务或迁移中时禁用目录操作并展示明确提示', () => {
    const dir = {
      currentDir: 'D:\\Models',
      defaultDir: 'C:\\Default',
      isCustom: true,
    };
    const { rerender } = render(
      <PetStorageDirSection
        storageDir={dir}
        migratingDir={false}
        migrationNotice={null}
        hasActiveDownloads
        onPickStorageDir={vi.fn(async () => {})}
        onResetStorageDir={vi.fn(async () => {})}
      />,
    );
    expect(screen.getByRole('button', { name: '更改目录并自动迁移' }).matches(':disabled')).toBe(
      true,
    );
    expect(screen.getByRole('button', { name: '恢复默认目录' }).matches(':disabled')).toBe(true);
    expect(screen.getByText(/请先等待完成或取消下载后再更改存储目录/)).toBeTruthy();

    rerender(
      <PetStorageDirSection
        storageDir={dir}
        migratingDir
        migrationNotice={null}
        hasActiveDownloads={false}
        onPickStorageDir={vi.fn(async () => {})}
        onResetStorageDir={vi.fn(async () => {})}
      />,
    );
    expect(screen.getByRole('button', { name: '正在迁移…' }).matches(':disabled')).toBe(true);
  });
});
