/**
 * @file 攻略一图流 PNG 导出的桌面端 Tauri IPC 桥接：保存目录查询/选择/重置、安全落盘写盘与资源管理器定位。
 */
import { invoke } from '@tauri-apps/api/core';

/** 桌面端当前生效的攻略一图流保存目录信息。 */
export interface LineupExportDir {
  /** 当前生效保存目录的绝对路径。 */
  readonly dir: string;
  /** 是否为用户自定义目录（false 表示系统默认下载目录）。 */
  readonly isCustom: boolean;
}

/** 导出完成后的前端展示反馈状态。 */
export interface LineupExportFeedback {
  /** 反馈类型：桌面端落盘成功、网页端触发下载提示或失败报错。 */
  readonly kind: 'saved' | 'web' | 'error';
  /** 主提示文案或错误详情。 */
  readonly message: string;
  /** 桌面端保存成功时的完整绝对文件路径。 */
  readonly savedPath?: string;
}

/** 检测当前是否运行在 Tauri 桌面客户端环境中。@returns 是否可调用原生导出命令。 */
export function isLineupExportDesktop(): boolean {
  return (
    typeof window !== 'undefined' &&
    Object.prototype.hasOwnProperty.call(window, '__TAURI_INTERNALS__')
  );
}

/** 运行时校验后端返回的保存目录结构。@param value 未知返回值。@returns 合法目录信息。 */
function parseExportDir(value: unknown): LineupExportDir {
  if (typeof value !== 'object' || value === null) {
    throw new Error('保存目录返回格式无效');
  }
  const record = value as Record<string, unknown>;
  if (
    typeof record.dir !== 'string' ||
    !record.dir.trim() ||
    typeof record.isCustom !== 'boolean'
  ) {
    throw new Error('保存目录字段格式无效');
  }
  return { dir: record.dir, isCustom: record.isCustom };
}

/** 查询桌面端当前攻略一图流保存目录。@returns 当前目录与是否自定义。 */
export async function getLineupExportDir(): Promise<LineupExportDir> {
  const result = await invoke<unknown>('get_lineup_export_dir');
  return parseExportDir(result);
}

/** 打开系统原生目录选择弹框并持久化自定义目录；用户取消时返回 null。@returns 最新目录或 null。 */
export async function pickLineupExportDir(): Promise<LineupExportDir | null> {
  const result = await invoke<unknown>('pick_lineup_export_dir');
  if (result === null || result === undefined) return null;
  return parseExportDir(result);
}

/** 清除自定义目录配置，恢复系统默认下载目录。@returns 恢复后的默认目录信息。 */
export async function resetLineupExportDir(): Promise<LineupExportDir> {
  const result = await invoke<unknown>('reset_lineup_export_dir');
  return parseExportDir(result);
}

/** 从 Canvas 提取不含 Data URL 前缀的 PNG Base64 字符串。@param canvas 目标画布。@returns Base64 文本。 */
export function canvasToPngBase64(canvas: HTMLCanvasElement): string {
  const dataUrl = canvas.toDataURL('image/png');
  const prefix = 'data:image/png;base64,';
  if (!dataUrl.startsWith(prefix)) {
    throw new Error('当前画布无法编码为 PNG 图片');
  }
  return dataUrl.slice(prefix.length);
}

/** 将一图流 PNG 字节交由 Rust 原子保存，返回保存成功的完整绝对文件路径。@param fileName 建议文件名。@param dataBase64 PNG Base64 载荷。@returns 完整绝对文件路径。 */
export async function saveLineupExportPng(fileName: string, dataBase64: string): Promise<string> {
  const result = await invoke<unknown>('save_lineup_export_png', { fileName, dataBase64 });
  if (typeof result !== 'string' || !result.trim()) {
    throw new Error('未返回有效的保存路径');
  }
  return result;
}

/** 在 Windows 资源管理器中高亮定位已保存的攻略 PNG 文件。@param path 完整绝对文件路径。 */
export async function revealExportedFile(path: string): Promise<void> {
  await invoke<unknown>('reveal_exported_file', { path });
}

/** 统一格式化异步错误消息。@param error 捕获的未知异常。@returns 可读中文错误说明。 */
export function formatExportError(error: unknown): string {
  if (error instanceof Error && error.message.trim()) return error.message;
  if (typeof error === 'string' && error.trim()) return error;
  return '操作失败，请稍后重试';
}

/** 复制导出文件路径到系统剪贴板。@param text 完整路径文本。@returns 是否复制成功。 */
export async function copyExportPath(text: string): Promise<boolean> {
  if (!navigator.clipboard || typeof navigator.clipboard.writeText !== 'function') return false;
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
