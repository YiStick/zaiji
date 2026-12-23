/** @file 覆盖 usePetStorageDir 与 usePetCharacter 的并发锁、监听取消与卸载保护分支。 */
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const getStorageDirMock = vi.fn();
const chooseStorageDirMock = vi.fn();
const setStorageDirMock = vi.fn();
const readPetCharacterMock = vi.fn();
const watchPetCharacterMock = vi.fn();
const writePetCharacterMock = vi.fn();

vi.mock('../../src/features/desktop-pet/services/pet-model-bridge', () => ({
  getPetModelStorageDir: (...args: unknown[]) => getStorageDirMock(...args),
  choosePetModelStorageDir: (...args: unknown[]) => chooseStorageDirMock(...args),
  setPetModelStorageDir: (...args: unknown[]) => setStorageDirMock(...args),
}));
vi.mock('../../src/features/desktop-pet/services/pet-character-bridge', () => ({
  readPetCharacter: (...args: unknown[]) => readPetCharacterMock(...args),
  watchPetCharacter: (...args: unknown[]) => watchPetCharacterMock(...args),
  writePetCharacter: (...args: unknown[]) => writePetCharacterMock(...args),
}));

import { usePetCharacter } from '../../src/features/desktop-pet/hooks/usePetCharacter';
import { usePetStorageDir } from '../../src/features/desktop-pet/hooks/usePetStorageDir';
import type {
  PetModelMigrationResult,
  PetModelStorageDir,
} from '../../src/features/desktop-pet/services/pet-model-bridge';

/** 创建可控延迟 Promise。@returns 控制器。 */
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

beforeEach(() => {
  getStorageDirMock.mockReset().mockResolvedValue({
    currentDir: 'C:\\pet',
    defaultDir: 'C:\\pet',
    isCustom: false,
  });
  chooseStorageDirMock.mockReset();
  setStorageDirMock.mockReset();
  readPetCharacterMock.mockReset();
  watchPetCharacterMock.mockReset();
  writePetCharacterMock.mockReset();
});

describe('usePetStorageDir 分支覆盖', () => {
  it('覆盖初始化/迁移/选目录在卸载后结算及迁移中并发拦截分支', async () => {
    const onError = vi.fn();
    const dirOk = deferred<PetModelStorageDir>();
    getStorageDirMock.mockReturnValueOnce(dirOk.promise);
    const h1 = renderHook(() => usePetStorageDir(onError, vi.fn().mockResolvedValue(undefined)));
    h1.unmount();
    await act(async () => {
      dirOk.resolve({ currentDir: 'D:\\p', defaultDir: 'C:\\p', isCustom: true });
      await Promise.resolve();
    });

    const dirErr = deferred<PetModelStorageDir>();
    getStorageDirMock.mockReturnValueOnce(dirErr.promise);
    const h2 = renderHook(() => usePetStorageDir(onError, vi.fn().mockResolvedValue(undefined)));
    h2.unmount();
    await act(async () => {
      dirErr.reject(new Error('dir-err'));
      await Promise.resolve();
    });

    const setOk = deferred<PetModelMigrationResult>();
    setStorageDirMock.mockReturnValueOnce(setOk.promise);
    const h3 = renderHook(() => usePetStorageDir(onError, vi.fn().mockResolvedValue(undefined)));
    let resetTask!: Promise<void>;
    act(() => {
      resetTask = h3.result.current.resetStorageDir();
    });
    await h3.result.current.pickAndChangeStorageDir();
    await h3.result.current.resetStorageDir();
    h3.unmount();
    await act(async () => {
      setOk.resolve({
        currentDir: 'C:\\p',
        defaultDir: 'C:\\p',
        isCustom: false,
        migratedCount: 0,
        migratedBytes: 0,
      });
      await resetTask;
    });

    const onMigrated = deferred<void>();
    chooseStorageDirMock.mockResolvedValueOnce('D:\\p');
    setStorageDirMock.mockResolvedValueOnce({
      currentDir: 'D:\\p',
      defaultDir: 'C:\\p',
      isCustom: true,
      migratedCount: 1,
      migratedBytes: 100,
    });
    const h4 = renderHook(() => usePetStorageDir(onError, () => onMigrated.promise));
    let migTask!: Promise<void>;
    act(() => {
      migTask = h4.result.current.pickAndChangeStorageDir();
    });
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
      h4.unmount();
      onMigrated.resolve();
      await migTask;
    });

    const setErr = deferred<PetModelMigrationResult>();
    setStorageDirMock.mockReturnValueOnce(setErr.promise);
    const h5 = renderHook(() => usePetStorageDir(onError, vi.fn().mockResolvedValue(undefined)));
    let errTask!: Promise<void>;
    act(() => {
      errTask = h5.result.current.resetStorageDir();
    });
    h5.unmount();
    await act(async () => {
      setErr.reject(new Error('reset-fail'));
      await errTask;
    });

    const pickErr = deferred<string | null>();
    chooseStorageDirMock.mockReturnValueOnce(pickErr.promise);
    const h6 = renderHook(() => usePetStorageDir(onError, vi.fn().mockResolvedValue(undefined)));
    let pickTask!: Promise<void>;
    act(() => {
      pickTask = h6.result.current.pickAndChangeStorageDir();
    });
    h6.unmount();
    await act(async () => {
      pickErr.reject(new Error('pick-fail'));
      await pickTask;
    });
    expect(onError).not.toHaveBeenCalledWith(expect.stringContaining('失败'));
  });
});

describe('usePetCharacter 分支覆盖', () => {
  it('覆盖未就绪拦截、卸载后立即取消监听以及恢复成功/失败晚到忽略分支', async () => {
    const watchDef = deferred<() => void>();
    const stopSpy = vi.fn();
    let emit: ((v: string | null) => void) | undefined;
    watchPetCharacterMock.mockImplementationOnce((cb: (v: string | null) => void) => {
      emit = cb;
      return watchDef.promise;
    });
    const h1 = renderHook(() => usePetCharacter());
    await h1.result.current.select('ootengu');
    expect(writePetCharacterMock).not.toHaveBeenCalled();
    h1.unmount();
    await act(async () => {
      emit?.('ootengu');
      watchDef.resolve(stopSpy);
      await Promise.resolve();
    });
    expect(stopSpy).toHaveBeenCalledTimes(1);

    const readOk = deferred<string | null>();
    watchPetCharacterMock.mockResolvedValueOnce(vi.fn());
    readPetCharacterMock.mockReturnValueOnce(readOk.promise);
    const h2 = renderHook(() => usePetCharacter());
    await act(async () => {
      await Promise.resolve();
    });
    h2.unmount();
    await act(async () => {
      readOk.resolve('ootengu');
      await Promise.resolve();
    });

    const readErr = deferred<string | null>();
    watchPetCharacterMock.mockResolvedValueOnce(vi.fn());
    readPetCharacterMock.mockReturnValueOnce(readErr.promise);
    const h3 = renderHook(() => usePetCharacter());
    await act(async () => {
      await Promise.resolve();
    });
    h3.unmount();
    await act(async () => {
      readErr.reject(new Error('read-err'));
      await Promise.resolve();
    });
    expect(h3.result.current.error).toBe('');
  });
});
