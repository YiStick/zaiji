/**
 * @file 管理一图流 PNG 导出的保存位置状态、目录选择/恢复、桌面落盘保存、路径复制与打开位置动作。
 */
import { useCallback, useEffect, useState } from 'react';
import {
  canvasToPngBase64,
  copyExportPath,
  formatExportError,
  getLineupExportDir,
  isLineupExportDesktop,
  pickLineupExportDir,
  resetLineupExportDir,
  revealExportedFile,
  saveLineupExportPng,
  type LineupExportDir,
  type LineupExportFeedback,
} from '../services/lineup-export-service';
import { downloadCanvasPng } from '../utils/lineup-qr';

/** Hook 返回的保存目录状态与导出动作集合。 */
export interface UseLineupExportSaveResult {
  /** 是否处于 Tauri 桌面客户端环境。 */
  readonly desktop: boolean;
  /** 桌面端当前生效目录（读取中或网页端为 null）。 */
  readonly exportDir: LineupExportDir | null;
  /** 是否正在切换/恢复目录。 */
  readonly dirBusy: boolean;
  /** 是否正在保存 PNG。 */
  readonly saving: boolean;
  /** 是否刚刚复制成功。 */
  readonly copiedPath: boolean;
  /** 导出/报错内联反馈。 */
  readonly feedback: LineupExportFeedback | null;
  /** 打开原生目录选择框更改保存目录。 */
  readonly pickDir: () => Promise<void>;
  /** 清除自定义目录恢复默认下载目录。 */
  readonly resetDir: () => Promise<void>;
  /** 导出当前画布为 PNG。 */
  readonly exportCanvas: (canvas: HTMLCanvasElement | null, title: string) => Promise<void>;
  /** 复制保存后的完整路径。 */
  readonly copySavedPath: (path: string) => Promise<void>;
  /** 在系统资源管理器中定位已保存的文件。 */
  readonly revealFile: (path: string) => Promise<void>;
}

/**
 * 封装一图流 PNG 导出的保存目录持久化交互与落盘反馈。
 * @param onExported 导出完成后的上层通知回调。
 * @returns 保存位置状态与操作方法。
 */
export function useLineupExportSave(
  onExported: (message: string) => void,
): UseLineupExportSaveResult {
  const desktop = isLineupExportDesktop();
  const [exportDir, setExportDir] = useState<LineupExportDir | null>(null);
  const [dirBusy, setDirBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [copiedPath, setCopiedPath] = useState(false);
  const [feedback, setFeedback] = useState<LineupExportFeedback | null>(null);

  useEffect(() => {
    if (!desktop) return;
    let cancelled = false;
    void getLineupExportDir()
      .then((info) => {
        if (!cancelled) setExportDir(info);
      })
      .catch((error) => {
        if (!cancelled) setFeedback({ kind: 'error', message: formatExportError(error) });
      });
    return () => {
      cancelled = true;
    };
  }, [desktop]);

  const pickDir = useCallback(async () => {
    if (!desktop || dirBusy) return;
    setDirBusy(true);
    try {
      const next = await pickLineupExportDir();
      if (next) {
        setExportDir(next);
        setFeedback(null);
      }
    } catch (error) {
      setFeedback({ kind: 'error', message: formatExportError(error) });
    } finally {
      setDirBusy(false);
    }
  }, [desktop, dirBusy]);

  const resetDir = useCallback(async () => {
    if (!desktop || dirBusy) return;
    setDirBusy(true);
    try {
      const next = await resetLineupExportDir();
      setExportDir(next);
      setFeedback(null);
    } catch (error) {
      setFeedback({ kind: 'error', message: formatExportError(error) });
    } finally {
      setDirBusy(false);
    }
  }, [desktop, dirBusy]);

  const exportCanvas = useCallback(
    async (canvas: HTMLCanvasElement | null, title: string) => {
      if (!canvas || saving) return;
      const fileName = `${title || 'zaiji-lineup'}-guide.png`;
      if (!desktop) {
        downloadCanvasPng(canvas, fileName);
        setFeedback({
          kind: 'web',
          message: '已触发浏览器下载（默认保存至浏览器下载目录）',
        });
        onExported('已导出 2x 高清攻略一图流 PNG');
        return;
      }
      setSaving(true);
      setCopiedPath(false);
      try {
        const base64 = canvasToPngBase64(canvas);
        const savedPath = await saveLineupExportPng(fileName, base64);
        setFeedback({ kind: 'saved', message: `已保存至：${savedPath}`, savedPath });
        onExported(`已保存至：${savedPath}`);
      } catch (error) {
        setFeedback({ kind: 'error', message: formatExportError(error) });
      } finally {
        setSaving(false);
      }
    },
    [desktop, onExported, saving],
  );

  const copySavedPath = useCallback(async (path: string) => {
    const ok = await copyExportPath(path);
    if (ok) {
      setCopiedPath(true);
    } else {
      setFeedback({ kind: 'error', message: '剪贴板不可用，请手动选中上方路径复制' });
    }
  }, []);

  const revealFile = useCallback(async (path: string) => {
    try {
      await revealExportedFile(path);
    } catch (error) {
      setFeedback({ kind: 'error', message: formatExportError(error) });
    }
  }, []);

  return {
    desktop,
    exportDir,
    dirBusy,
    saving,
    copiedPath,
    feedback,
    pickDir,
    resetDir,
    exportCanvas,
    copySavedPath,
    revealFile,
  };
}
