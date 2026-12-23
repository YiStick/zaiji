/** @file 角色快照 JSON 导出的桌面端 Tauri IPC 桥接与 Web 端 Blob 下载降级。 */
import { invoke } from '@tauri-apps/api/core';
import type { SyncScopeId } from '@zaiji/game-assets';
import { getClientCategoryLogger } from '../../../shared/logging/client-logger';
import type { AccountSnapshot } from '../../../shared/types/account-types';

/** 桌面端快照导出目录配置。 */
export interface SnapshotExportDirInfo {
  /** 当前生效导出目录绝对路径。 */
  readonly path: string;
  /** 是否为用户自定义目录。 */
  readonly isCustom: boolean;
  /** 系统默认导出目录绝对路径。 */
  readonly defaultPath: string;
}

/** 桌面端快照 JSON 文件落盘结果。 */
export interface SnapshotExportResult {
  /** 实际写入的完整绝对路径。 */
  readonly filePath: string;
  /** 实际文件名（重名递增不覆盖）。 */
  readonly fileName: string;
  /** 实际写入的 UTF-8 字节数。 */
  readonly bytes: number;
}

/** Web 端浏览器下载触发结果。 */
export interface WebSnapshotDownloadResult {
  /** 触发下载的建议文件名。 */
  readonly fileName: string;
  /** UTF-8 字节数。 */
  readonly bytes: number;
}

/**
 * 检测当前是否运行在 Tauri 桌面客户端环境。
 * @returns 为 true 时可调用原生快照导出目录与落盘命令。
 */
export function isSnapshotExportDesktop(): boolean {
  return (
    typeof window !== 'undefined' &&
    Object.prototype.hasOwnProperty.call(window, '__TAURI_INTERNALS__')
  );
}

/** 运行时校验后端返回的导出目录信息。 */
function parseDirInfo(raw: unknown): SnapshotExportDirInfo {
  if (typeof raw !== 'object' || raw === null) {
    throw new Error('快照导出目录返回格式无效');
  }
  const record = raw as Record<string, unknown>;
  if (
    typeof record.path !== 'string' ||
    !record.path.trim() ||
    typeof record.isCustom !== 'boolean' ||
    typeof record.defaultPath !== 'string' ||
    !record.defaultPath.trim()
  ) {
    throw new Error('快照导出目录字段格式无效');
  }
  return {
    path: record.path,
    isCustom: record.isCustom,
    defaultPath: record.defaultPath,
  };
}

/** 运行时校验后端返回的快照文件写入结果。 */
function parseExportResult(raw: unknown): SnapshotExportResult {
  if (typeof raw !== 'object' || raw === null) {
    throw new Error('快照导出结果格式无效');
  }
  const record = raw as Record<string, unknown>;
  if (
    typeof record.filePath !== 'string' ||
    !record.filePath.trim() ||
    typeof record.fileName !== 'string' ||
    !record.fileName.trim() ||
    typeof record.bytes !== 'number' ||
    !Number.isFinite(record.bytes)
  ) {
    throw new Error('快照导出结果字段格式无效');
  }
  return {
    filePath: record.filePath,
    fileName: record.fileName,
    bytes: record.bytes,
  };
}

/**
 * 读取桌面端当前生效的快照导出目录配置。
 * @returns 当前目录、是否自定义及默认目录路径。
 */
export async function getSnapshotExportDir(): Promise<SnapshotExportDirInfo> {
  const raw = await invoke<unknown>('get_snapshot_export_dir');
  return parseDirInfo(raw);
}

/**
 * 打开系统原生目录选择弹框并持久化自定义快照导出目录；用户取消返回 null。
 * @returns 新目录配置或 null。
 */
export async function pickSnapshotExportDir(): Promise<SnapshotExportDirInfo | null> {
  const raw = await invoke<unknown>('pick_snapshot_export_dir');
  if (raw === null || raw === undefined) return null;
  return parseDirInfo(raw);
}

/**
 * 清除自定义配置并恢复系统默认快照导出目录。
 * @returns 恢复后的默认目录配置。
 */
export async function resetSnapshotExportDir(): Promise<SnapshotExportDirInfo> {
  const raw = await invoke<unknown>('reset_snapshot_export_dir');
  return parseDirInfo(raw);
}

/**
 * 将序列化后的快照 JSON 交给 Rust 异步原子写盘，重名自动递增绝不静默覆盖。
 * @param fileName 建议文件名。
 * @param content UTF-8 JSON 字符串。
 * @param directory 可选目标目录，省略则使用当前配置目录。
 * @returns 写入后的完整路径、文件名与字节数。
 */
export async function saveSnapshotExportJson(
  fileName: string,
  content: string,
  directory?: string | null,
): Promise<SnapshotExportResult> {
  const logger = getClientCategoryLogger('storage');
  try {
    const raw = await invoke<unknown>('save_snapshot_export_json', {
      fileName,
      content,
      directory: directory ?? null,
    });
    const result = parseExportResult(raw);
    logger.info('角色快照导出落盘成功', { context: { bytes: result.bytes } });
    return result;
  } catch (error) {
    logger.captureError(error, '角色快照导出落盘失败');
    throw error;
  }
}

/**
 * 在系统文件管理器中高亮定位已导出的快照 JSON 文件。
 * @param path 已导出的完整本地文件路径。
 */
export async function revealExportedSnapshot(path: string): Promise<void> {
  await invoke<unknown>('reveal_exported_snapshot', { path });
}

/**
 * 为角色快照构造安全且语义清晰的导出文件名。
 * @param snapshot 待导出角色快照。
 * @param scopes 本次勾选导出的数据域列表。
 * @param now 可选时间戳（便于单测锁定）。
 * @returns 带 `.json` 后缀的安全文件名。
 */
export function buildSnapshotExportFileName(
  snapshot: AccountSnapshot,
  scopes: readonly SyncScopeId[],
  now: Date = new Date(),
): string {
  const rawName = (snapshot.name ?? '').trim() || '未命名角色';
  const safeName = rawName.replace(/[<>:"/\\|?*]+/g, '_').slice(0, 32);
  const pad = (n: number): string => String(n).padStart(2, '0');
  const stamp = [
    now.getFullYear(),
    pad(now.getMonth() + 1),
    pad(now.getDate()),
    '-',
    pad(now.getHours()),
    pad(now.getMinutes()),
    pad(now.getSeconds()),
  ].join('');
  const scopeTag = scopes.length === 8 ? '全量' : `${scopes.length}域`;
  return `崽记快照-${safeName}-${scopeTag}-${stamp}.json`;
}

/**
 * 非 Tauri 浏览器环境降级：通过 Blob 与隐藏下载链接触发本地 `.json` 文件保存。
 * @param fileName 建议文件名。
 * @param content UTF-8 JSON 文本。
 * @returns 文件名与 UTF-8 字节数。
 */
export function triggerWebSnapshotDownload(
  fileName: string,
  content: string,
): WebSnapshotDownloadResult {
  const bytes = new TextEncoder().encode(content).byteLength;
  const blob = new Blob([content], { type: 'application/json;charset=utf-8' });
  if (typeof URL.createObjectURL === 'function' && typeof document !== 'undefined') {
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(objectUrl);
  }
  return { fileName, bytes };
}

/**
 * 统一格式化快照导出/导入异步错误文本。
 * @param reason 捕获的未知异常。
 * @returns 可读中文错误说明。
 */
export function formatSnapshotBridgeError(reason: unknown): string {
  if (reason instanceof Error && reason.message.trim()) return reason.message;
  if (typeof reason === 'string' && reason.trim()) return reason;
  return '操作失败，请稍后重试。';
}
