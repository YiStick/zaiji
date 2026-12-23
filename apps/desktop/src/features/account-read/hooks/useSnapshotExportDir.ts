/** @file 快照导出目录加载、原生目录选择与恢复默认状态管理 Hook。 */
import { useCallback, useEffect, useState } from 'react';
import {
  formatSnapshotBridgeError,
  getSnapshotExportDir,
  isSnapshotExportDesktop,
  pickSnapshotExportDir,
  resetSnapshotExportDir,
  type SnapshotExportDirInfo,
} from '../services/snapshot-export-bridge';

/** useSnapshotExportDir 的返回值契约。 */
export interface SnapshotExportDirState {
  /** 是否运行在 Tauri 桌面端。 */
  readonly desktop: boolean;
  /** 当前生效导出目录信息，未就绪或非桌面端时为 null。 */
  readonly exportDir: SnapshotExportDirInfo | null;
  /** 目录读取或切换中标记。 */
  readonly dirBusy: boolean;
  /** 目录操作失败时的中文错误提示。 */
  readonly dirError: string;
  /** 弹出系统目录选择器切换自定义目录。 */
  readonly pickDir: () => Promise<void>;
  /** 清除自定义目录配置，恢复系统默认目录。 */
  readonly resetDir: () => Promise<void>;
}

/**
 * 管理桌面端快照导出目录的查询、更改与重置状态；非桌面端保持静默降级。
 * @returns 目录信息、忙碌状态与操作方法。
 */
export function useSnapshotExportDir(): SnapshotExportDirState {
  const desktop = isSnapshotExportDesktop();
  const [exportDir, setExportDir] = useState<SnapshotExportDirInfo | null>(null);
  const [dirBusy, setDirBusy] = useState(false);
  const [dirError, setDirError] = useState('');

  useEffect(() => {
    if (!desktop) return;
    let active = true;
    setDirBusy(true);
    void getSnapshotExportDir()
      .then((info) => {
        if (active) setExportDir(info);
      })
      .catch((reason: unknown) => {
        if (active) setDirError(formatSnapshotBridgeError(reason));
      })
      .finally(() => {
        if (active) setDirBusy(false);
      });
    return () => {
      active = false;
    };
  }, [desktop]);

  const pickDir = useCallback(async (): Promise<void> => {
    setDirError('');
    setDirBusy(true);
    try {
      const picked = await pickSnapshotExportDir();
      if (picked) setExportDir(picked);
    } catch (reason: unknown) {
      setDirError(formatSnapshotBridgeError(reason));
    } finally {
      setDirBusy(false);
    }
  }, []);

  const resetDir = useCallback(async (): Promise<void> => {
    setDirError('');
    setDirBusy(true);
    try {
      const restored = await resetSnapshotExportDir();
      setExportDir(restored);
    } catch (reason: unknown) {
      setDirError(formatSnapshotBridgeError(reason));
    } finally {
      setDirBusy(false);
    }
  }, []);

  return { desktop, exportDir, dirBusy, dirError, pickDir, resetDir };
}
