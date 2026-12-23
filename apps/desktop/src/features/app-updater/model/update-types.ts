/** @file 应用增量更新前端数据模型、偏好序列化、镜像校验与体积节省格式化。 */

/** 持久化在独立设置文件中的更新偏好键名。 */
export const APP_UPDATER_CONFIG_KEY = 'zaiji-app-updater-v1';

/** 用户可配置的应用更新偏好。 */
export interface AppUpdateConfig {
  /** 启动客户端后是否自动静默检查一次更新（默认开启）。 */
  readonly autoCheckOnStartup: boolean;
  /** 可选国内镜像加速前缀（如 `https://ghproxy.net/`），留空直连 GitHub。 */
  readonly mirrorPrefix: string;
}

/** 后端 `check_app_update` 返回的检查结果契约。 */
export interface AppUpdateCheckResult {
  readonly status: 'up-to-date' | 'available' | 'unconfigured';
  readonly currentVersion: string;
  readonly latestVersion: string | null;
  readonly publishedAt: string | null;
  readonly notes: string | null;
  readonly releaseTag: string | null;
  readonly mode: 'delta' | 'full' | null;
  readonly deltaBytes: number | null;
  readonly fullBytes: number | null;
  readonly fallbackReason: string | null;
  readonly canAutoApply: boolean;
  readonly message: string | null;
}

/** 后端经 Channel 推送的实时下载/差分/替换阶段进度。 */
export interface AppUpdateProgress {
  readonly stage: 'downloading' | 'verifying' | 'patching' | 'applying' | 'fallback' | 'done';
  readonly mode: 'delta' | 'full';
  readonly downloadedBytes: number;
  readonly totalBytes: number | null;
  readonly message: string;
}

/** 后端 `download_and_apply_update` 返回的执行结果。 */
export interface AppUpdateApplyResult {
  readonly appliedMode: 'delta' | 'full';
  readonly targetVersion: string;
  readonly needsRestart: boolean;
  readonly launchedInstaller: boolean;
  readonly message: string;
}

/** 默认更新偏好：启动时自动检查一次，默认直连 GitHub。 */
export function defaultAppUpdateConfig(): AppUpdateConfig {
  return { autoCheckOnStartup: true, mirrorPrefix: '' };
}

/** 规范化用户输入的更新偏好。 */
export function normalizeAppUpdateConfig(input: Partial<AppUpdateConfig>): AppUpdateConfig {
  return {
    autoCheckOnStartup:
      typeof input.autoCheckOnStartup === 'boolean' ? input.autoCheckOnStartup : true,
    mirrorPrefix: typeof input.mirrorPrefix === 'string' ? input.mirrorPrefix.trim() : '',
  };
}

function hasControlChar(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) return true;
  }
  return false;
}

/** 校验镜像加速前缀，合法返回 `null`，非法返回可读中文提示。 */
export function validateUpdateMirrorPrefix(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.length > 200) return '镜像加速前缀长度不能超过 200 个字符。';
  if (!/^https:\/\/[^\s]+$/i.test(trimmed) || hasControlChar(trimmed)) {
    return '镜像加速前缀必须以 https:// 开头且不能包含空白字符。';
  }
  return null;
}

/** 解析已保存的更新偏好 JSON，缺失或损坏时安全回退默认值。 */
export function parseAppUpdateConfig(raw: string | null | undefined): AppUpdateConfig {
  if (!raw) return defaultAppUpdateConfig();
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      return defaultAppUpdateConfig();
    }
    const clean = normalizeAppUpdateConfig(parsed as Partial<AppUpdateConfig>);
    if (validateUpdateMirrorPrefix(clean.mirrorPrefix) !== null) {
      return defaultAppUpdateConfig();
    }
    return clean;
  } catch {
    return defaultAppUpdateConfig();
  }
}

/** 序列化更新偏好供独立配置文件持久化保存。 */
export function serializeAppUpdateConfig(config: AppUpdateConfig): string {
  const clean = normalizeAppUpdateConfig(config);
  return JSON.stringify({ version: 1, ...clean });
}

/** 将字节数格式化为易读体积文本（KB / MB）。 */
export function formatUpdateBytes(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined || !Number.isFinite(bytes) || bytes < 0) return '未知';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/** 计算增量补丁相对完整安装包节省的流量百分比（0–99）。 */
export function calcDeltaSavingsPercent(
  deltaBytes: number | null,
  fullBytes: number | null,
): number | null {
  if (!deltaBytes || !fullBytes || fullBytes <= 0 || deltaBytes >= fullBytes) return null;
  return Math.max(1, Math.min(99, Math.round((1 - deltaBytes / fullBytes) * 100)));
}
