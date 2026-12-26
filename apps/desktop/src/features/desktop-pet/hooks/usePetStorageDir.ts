/** @file 管理桌宠模型存储目录读取、选择更改、恢复默认与数据迁移反馈状态。 */
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  choosePetModelStorageDir,
  getPetModelStorageDir,
  setPetModelStorageDir,
  type PetModelMigrationResult,
  type PetModelStorageDir,
} from '../services/pet-model-bridge';

/** 将迁移字节数格式化为易读体积文本。@param bytes 字节数。@returns 格式化字符串。 */
function formatMigratedBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(1)} MB`;
  return `${(mb / 1024).toFixed(2)} GB`;
}

/** 按迁移结果生成面向用户的中文结果提示。@param result 迁移结果。@param isReset 是否为恢复默认。@returns 提示文案。 */
function buildMigrationNotice(result: PetModelMigrationResult, isReset: boolean): string {
  if (result.migratedCount > 0) {
    const verb = isReset ? '已恢复默认目录并迁回' : '已切换存储目录并迁移';
    return `${verb} ${result.migratedCount} 个模型（${formatMigratedBytes(result.migratedBytes)}）`;
  }
  return isReset ? '已恢复默认存储目录' : '已切换存储目录';
}

/**
 * 维护自定义模型存储目录与自动迁移交互，供 `usePetModels` 组合导出。
 * @param onError 错误上报回调。
 * @param onMigrated 迁移完成后刷新已安装模型列表的回调。
 * @returns 目录状态、迁移中标识、结果提示与操作方法。
 */
export function usePetStorageDir(
  onError: (message: string) => void,
  onMigrated: () => Promise<void>,
) {
  const [storageDir, setStorageDir] = useState<PetModelStorageDir | null>(null);
  const [migratingDir, setMigratingDir] = useState(false);
  const [migrationNotice, setMigrationNotice] = useState<string | null>(null);
  /** migratingRef 同步加锁，避免连点触发并发目录迁移。 */
  const migratingRef = useRef(false);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    void getPetModelStorageDir()
      .then((info) => {
        if (mounted.current) setStorageDir(info);
      })
      .catch((reason) => {
        if (mounted.current) onError(`读取模型存储目录失败：${String(reason)}`);
      });
    return () => {
      mounted.current = false;
    };
  }, [onError]);

  /** 统一执行目录变更或恢复默认，并在成功后刷新已安装模型清单。@param targetDir 目标目录或 null。@param alreadyLocked 是否已由外层弹窗预先持有互斥锁。 */
  const applyStorageDir = useCallback(
    async (targetDir: string | null, alreadyLocked = false): Promise<void> => {
      if (!alreadyLocked && migratingRef.current) return;
      const isReset = targetDir === null;
      migratingRef.current = true;
      setMigratingDir(true);
      onError('');
      setMigrationNotice(null);
      try {
        const result = await setPetModelStorageDir(targetDir);
        if (!mounted.current) return;
        setStorageDir({
          currentDir: result.currentDir,
          defaultDir: result.defaultDir,
          isCustom: result.isCustom,
        });
        await onMigrated();
        if (mounted.current) setMigrationNotice(buildMigrationNotice(result, isReset));
      } catch (reason) {
        if (mounted.current) {
          const prefix = isReset ? '恢复默认目录失败' : '更改存储目录失败';
          onError(`${prefix}：${String(reason)}`);
        }
      } finally {
        migratingRef.current = false;
        if (mounted.current) setMigratingDir(false);
      }
    },
    [onError, onMigrated],
  );

  const pickAndChangeStorageDir = useCallback(async (): Promise<void> => {
    if (migratingRef.current) return;
    migratingRef.current = true;
    onError('');
    let picked: string | null;
    try {
      picked = await choosePetModelStorageDir();
    } catch (reason) {
      migratingRef.current = false;
      if (mounted.current) onError(`选择存储目录失败：${String(reason)}`);
      return;
    }
    if (!picked || !mounted.current) {
      migratingRef.current = false;
      return;
    }
    await applyStorageDir(picked, true);
  }, [applyStorageDir, onError]);

  const resetStorageDir = useCallback(async (): Promise<void> => {
    if (migratingRef.current) return;
    await applyStorageDir(null, false);
  }, [applyStorageDir]);

  const dismissMigrationNotice = useCallback((): void => {
    setMigrationNotice(null);
  }, []);

  return {
    storageDir,
    migratingDir,
    migrationNotice,
    dismissMigrationNotice,
    pickAndChangeStorageDir,
    resetStorageDir,
  };
}
