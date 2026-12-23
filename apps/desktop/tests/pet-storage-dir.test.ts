// @vitest-environment jsdom
/** @file 验证自定义模型存储目录桥接校验与 usePetStorageDir / usePetModels 目录迁移流转。 */
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { usePetStorageDir } from '../src/features/desktop-pet/hooks/usePetStorageDir';
import {
  choosePetModelStorageDir,
  getPetModelStorageDir,
  setPetModelStorageDir,
} from '../src/features/desktop-pet/services/pet-model-bridge';

const native = vi.hoisted(() => ({
  invoke: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
}));

vi.mock('@tauri-apps/api/core', () => ({
  invoke: native.invoke,
  Channel: class {},
}));

describe('桌宠模型存储目录原生桥接', () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(() => vi.unstubAllGlobals());

  it('非桌面环境安全返回 null 或给出明确桌面提示', async () => {
    await expect(getPetModelStorageDir()).resolves.toBeNull();
    await expect(choosePetModelStorageDir()).resolves.toBeNull();
    await expect(setPetModelStorageDir('D:\\Models')).rejects.toThrow('仅桌面客户端');
  });

  it('桌面端严格校验目录查询、选择取消、迁移结果与非法载荷拦截', async () => {
    vi.stubGlobal('__TAURI_INTERNALS__', {});
    const defaultInfo = {
      currentDir: 'C:\\Users\\demo\\pet-models',
      defaultDir: 'C:\\Users\\demo\\pet-models',
      isCustom: false,
    };
    const migrated = {
      currentDir: 'D:\\YYS\\pet-models',
      defaultDir: defaultInfo.defaultDir,
      isCustom: true,
      migratedCount: 2,
      migratedBytes: 20_971_520,
    };
    native.invoke
      .mockResolvedValueOnce(defaultInfo)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce('D:\\YYS\\pet-models')
      .mockResolvedValueOnce(migrated)
      .mockResolvedValueOnce({ currentDir: '', defaultDir: 'C:\\a', isCustom: false })
      .mockResolvedValueOnce(123)
      .mockResolvedValueOnce({ ...defaultInfo, migratedCount: -1, migratedBytes: 0 });

    await expect(getPetModelStorageDir()).resolves.toEqual(defaultInfo);
    await expect(choosePetModelStorageDir()).resolves.toBeNull();
    await expect(choosePetModelStorageDir()).resolves.toBe('D:\\YYS\\pet-models');
    await expect(setPetModelStorageDir('D:\\YYS\\pet-models')).resolves.toEqual(migrated);
    expect(native.invoke).toHaveBeenCalledWith('set_pet_model_storage_dir', {
      targetDir: 'D:\\YYS\\pet-models',
    });

    await expect(setPetModelStorageDir('   ')).rejects.toThrow('不能为空');
    await expect(getPetModelStorageDir()).rejects.toThrow('字段不完整');
    await expect(choosePetModelStorageDir()).rejects.toThrow('格式无效');
    await expect(setPetModelStorageDir(null)).rejects.toThrow('统计字段无效');
  });
});

describe('usePetStorageDir 存储目录切换与恢复默认交互', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal('__TAURI_INTERNALS__', {});
  });
  afterEach(() => vi.unstubAllGlobals());

  it('覆盖初始化读取、用户取消选框、切换迁移（多种体积格式）及恢复默认目录', async () => {
    const defaultInfo = {
      currentDir: 'C:\\default\\pet-models',
      defaultDir: 'C:\\default\\pet-models',
      isCustom: false,
    };
    const onError = vi.fn();
    const onMigrated = vi.fn(async () => {});
    native.invoke.mockResolvedValueOnce(defaultInfo);

    const { result } = renderHook(() => usePetStorageDir(onError, onMigrated));
    await waitFor(() => expect(result.current.storageDir).toEqual(defaultInfo));

    native.invoke.mockResolvedValueOnce(null);
    await act(async () => {
      await result.current.pickAndChangeStorageDir();
    });
    expect(onMigrated).not.toHaveBeenCalled();

    native.invoke.mockResolvedValueOnce('D:\\PetModels').mockResolvedValueOnce({
      currentDir: 'D:\\PetModels',
      defaultDir: defaultInfo.defaultDir,
      isCustom: true,
      migratedCount: 2,
      migratedBytes: 15_728_640,
    });
    await act(async () => {
      await result.current.pickAndChangeStorageDir();
    });
    expect(result.current.storageDir?.isCustom).toBe(true);
    expect(result.current.migrationNotice).toContain('2 个模型（15.0 MB）');
    expect(onMigrated).toHaveBeenCalledTimes(1);

    act(() => result.current.dismissMigrationNotice());
    expect(result.current.migrationNotice).toBeNull();

    native.invoke.mockResolvedValueOnce({
      ...defaultInfo,
      migratedCount: 1,
      migratedBytes: 512,
    });
    await act(async () => {
      await result.current.resetStorageDir();
    });
    expect(result.current.storageDir?.isCustom).toBe(false);
    expect(result.current.migrationNotice).toContain('512 B');

    native.invoke
      .mockResolvedValueOnce('E:\\Empty')
      .mockResolvedValueOnce({
        currentDir: 'E:\\Empty',
        defaultDir: defaultInfo.defaultDir,
        isCustom: true,
        migratedCount: 0,
        migratedBytes: 0,
      })
      .mockResolvedValueOnce({
        ...defaultInfo,
        migratedCount: 1,
        migratedBytes: 2048,
      })
      .mockResolvedValueOnce('F:\\Huge')
      .mockResolvedValueOnce({
        currentDir: 'F:\\Huge',
        defaultDir: defaultInfo.defaultDir,
        isCustom: true,
        migratedCount: 3,
        migratedBytes: 2_147_483_648,
      })
      .mockResolvedValueOnce({
        ...defaultInfo,
        migratedCount: 0,
        migratedBytes: 0,
      });
    await act(async () => {
      await result.current.pickAndChangeStorageDir();
    });
    expect(result.current.migrationNotice).toBe('已切换存储目录');
    await act(async () => {
      await result.current.resetStorageDir();
    });
    expect(result.current.migrationNotice).toContain('2.0 KB');
    await act(async () => {
      await result.current.pickAndChangeStorageDir();
    });
    expect(result.current.migrationNotice).toContain('2.00 GB');
    await act(async () => {
      await result.current.resetStorageDir();
    });
    expect(result.current.migrationNotice).toBe('已恢复默认存储目录');
  });

  it('覆盖初始化读取失败、目录选框异常、迁移失败与恢复失败的错误上报', async () => {
    const onError = vi.fn();
    const onMigrated = vi.fn(async () => {});
    native.invoke.mockRejectedValueOnce(new Error('init err'));
    const { result } = renderHook(() => usePetStorageDir(onError, onMigrated));
    await waitFor(() =>
      expect(onError).toHaveBeenCalledWith(expect.stringContaining('读取模型存储目录失败')),
    );

    native.invoke.mockRejectedValueOnce(new Error('dialog err'));
    await act(async () => {
      await result.current.pickAndChangeStorageDir();
    });
    expect(onError).toHaveBeenCalledWith(expect.stringContaining('选择存储目录失败'));

    native.invoke
      .mockResolvedValueOnce('D:\\Busy')
      .mockRejectedValueOnce(new Error('存在活跃下载'));
    await act(async () => {
      await result.current.pickAndChangeStorageDir();
    });
    expect(onError).toHaveBeenCalledWith(expect.stringContaining('更改存储目录失败'));

    native.invoke.mockRejectedValueOnce(new Error('cannot restore'));
    await act(async () => {
      await result.current.resetStorageDir();
    });
    expect(onError).toHaveBeenCalledWith(expect.stringContaining('恢复默认目录失败'));
  });
});
