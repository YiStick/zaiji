/** @file 桌宠按需模型下载源配置与 GitHub Release / 加速镜像地址拼装纯函数。 */
import { validateHttpsMirrorPrefix } from '../../../shared/preferences/https-mirror-url';

/** 桌宠模型下载源配置，支持自定义 GitHub 仓库、Release 标签与可选国内加速前缀。 */
export interface PetDownloadSourceConfig {
  /** GitHub 仓库标识，格式为 `owner/repo`；留空表示尚未配置远程源。 */
  repo: string;
  /** 发布模型 ZIP 与 `pet-catalog.json` 的 Release 标签，默认 `pet-models-v1`。 */
  releaseTag: string;
  /** 可选加速镜像前缀，例如 `https://ghproxy.net/`；留空时直连 GitHub。 */
  mirrorPrefix: string;
}

/** 本机独立设置中保存模型下载源配置的白名单键名。 */
export const PET_DOWNLOAD_SOURCE_KEY = 'zaiji-pet-download-source-v1';

/** 默认开源模型下载仓库（对应 GitHub Releases 托管）。 */
const DEFAULT_PET_REPO = 'YiStick/zaiji';

/** 默认发布标签，与打包脚本 `tools/pack-pet-models.ts` 保持一致。 */
const DEFAULT_PET_RELEASE_TAG = 'pet-models-v1';

/** GitHub 仓库与标签校验正则。 */
const repoPattern = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const tagPattern = /^[A-Za-z0-9._-]{1,80}$/;
const assetFilePattern = /^[A-Za-z0-9._-]{1,120}$/;

/**
 * 生成默认下载源配置；默认指向官方 GitHub Release，支持用户自定义镜像或清空禁用远程拉取。
 * @returns 默认下载源配置对象。
 */
export function defaultPetDownloadSource(): PetDownloadSourceConfig {
  return {
    repo: DEFAULT_PET_REPO,
    releaseTag: DEFAULT_PET_RELEASE_TAG,
    mirrorPrefix: '',
  };
}

/**
 * 清理下载源配置字符串两端空白，确保存储与 URL 拼装一致。
 * @param config 原始输入配置。
 * @returns 规范化后的配置副本。
 */
export function normalizePetDownloadSource(
  config: Partial<PetDownloadSourceConfig>,
): PetDownloadSourceConfig {
  return {
    repo: typeof config.repo === 'string' ? config.repo.trim() : '',
    releaseTag:
      typeof config.releaseTag === 'string' && config.releaseTag.trim().length > 0
        ? config.releaseTag.trim()
        : DEFAULT_PET_RELEASE_TAG,
    mirrorPrefix: typeof config.mirrorPrefix === 'string' ? config.mirrorPrefix.trim() : '',
  };
}

/** 禁止 `.` 与 `..` 路径穿越段。 */
const hasDotSegment = (segment: string): boolean => segment === '.' || segment === '..';

/**
 * 校验用户输入的下载源配置，合法返回 `null`，非法返回可读中文提示。
 * @param config 待校验的下载源配置。
 * @returns 错误提示或 `null`。
 */
export function validatePetDownloadSourceInput(config: PetDownloadSourceConfig): string | null {
  /** clean 为去空白后的配置字段。 */
  const clean = normalizePetDownloadSource(config);
  if (clean.repo.length > 0) {
    const parts = clean.repo.split('/');
    if (clean.repo.length > 120 || !repoPattern.test(clean.repo) || parts.some(hasDotSegment)) {
      return '仓库格式无效，请填写如 owner/repo 的 GitHub 仓库名。';
    }
  }
  if (!tagPattern.test(clean.releaseTag) || hasDotSegment(clean.releaseTag))
    return 'Release 标签仅支持字母、数字、点、下划线和连字符。';
  const mirrorError = validateHttpsMirrorPrefix(clean.mirrorPrefix);
  if (mirrorError) return mirrorError;
  return null;
}

/**
 * 解析持久化 JSON 字符串为下载源配置，缺失或损坏时回退默认值；仅旧镜像前缀不合规时自动回退直连。
 * @param raw 原始 JSON 字符串。
 * @returns 可用的下载源配置。
 */
export function parsePetDownloadSource(raw: string | null | undefined): PetDownloadSourceConfig {
  if (!raw) return defaultPetDownloadSource();
  try {
    /** parsed 为待验证 JSON 值。 */
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed))
      return defaultPetDownloadSource();
    const clean = normalizePetDownloadSource(parsed as Partial<PetDownloadSourceConfig>);
    if (validatePetDownloadSourceInput(clean) === null) return clean;
    const withoutMirror = { ...clean, mirrorPrefix: '' };
    if (validatePetDownloadSourceInput(withoutMirror) === null) return withoutMirror;
    return defaultPetDownloadSource();
  } catch {
    return defaultPetDownloadSource();
  }
}

/**
 * 序列化下载源配置供持久化设置保存。
 * @param config 已校验的下载源配置。
 * @returns JSON 字符串。
 */
export function serializePetDownloadSource(config: PetDownloadSourceConfig): string {
  const clean = normalizePetDownloadSource(config);
  return JSON.stringify({ version: 1, ...clean });
}

/**
 * 根据下载源配置构造 GitHub Release 资产完整下载地址，并按需附加镜像加速前缀。
 * @param source 当前下载源配置。
 * @param fileName Release 中的资产文件名，例如 `ootengu.zip` 或 `pet-catalog.json`。
 * @returns 完整 HTTPS 下载地址；未配置仓库或文件名非法时返回 `null`。
 */
export function buildGitHubReleaseAssetUrl(
  source: PetDownloadSourceConfig,
  fileName: string,
): string | null {
  const clean = normalizePetDownloadSource(source);
  if (!clean.repo || validatePetDownloadSourceInput(clean) !== null) return null;
  if (!assetFilePattern.test(fileName) || hasDotSegment(fileName)) return null;
  /** rawUrl 为 GitHub 官方 Release 资产下载直链。 */
  const rawUrl = `https://github.com/${clean.repo}/releases/download/${clean.releaseTag}/${fileName}`;
  if (!clean.mirrorPrefix) return rawUrl;
  /** prefix 统一补齐尾部斜杠，兼容 `https://ghproxy.net` 与 `https://ghproxy.net/` 两种写法。 */
  const prefix = clean.mirrorPrefix.endsWith('/') ? clean.mirrorPrefix : `${clean.mirrorPrefix}/`;
  return `${prefix}${rawUrl}`;
}

/**
 * 构造远程 `pet-catalog.json` 清单地址。
 * @param source 当前下载源配置。
 * @returns 清单完整 HTTPS 地址或 `null`。
 */
export function buildPetCatalogUrl(source: PetDownloadSourceConfig): string | null {
  return buildGitHubReleaseAssetUrl(source, 'pet-catalog.json');
}
