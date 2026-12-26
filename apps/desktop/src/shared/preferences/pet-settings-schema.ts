/** @file 校验桌宠右键菜单配置与按需模型下载源配置，阻止损坏内容进入持久化设置。 */
import { validateHttpsMirrorPrefix } from './https-mirror-url';

/** 允许出现在桌宠右键菜单中的稳定菜单项标识（7 项规范结构）。 */
export const petMenuItemIds = [
  'workbench',
  'fengmo',
  'switch',
  'multiLaunch',
  'multiFront',
  'hide',
  'quit',
] as const;

/** 旧版双入口多开菜单项标识，仅用于读取老配置时无损迁移为单项 `multiLaunch`。 */
export const legacyPetMenuItemIds = ['multiLaunchStart', 'multiLaunchClose'] as const;

/** 旧版独立图鉴菜单项标识，仅用于读取老配置时无损合并进 `switch`（「形象与模型」）。 */
export const legacyPetModelMenuIds = ['gallery'] as const;

/** 允许的桌宠菜单项联合类型。 */
export type PetMenuItemIdSchema = (typeof petMenuItemIds)[number];

/** GitHub 仓库 owner/repo 命名约束，拒绝路径穿越或非法空白字符。 */
const githubRepoPattern = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
/** Release 标签字符约束，避免拼接出非法 URL 片段。 */
const releaseTagPattern = /^[A-Za-z0-9._-]{1,80}$/;

/**
 * 判断未知值是否为非数组普通对象。
 * @param value 待检查的未知值。
 * @returns 是否为普通键值对象。
 */
function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * 校验桌宠右键菜单持久化负载；读取阶段兼容旧版双多开入口与独立 `gallery` 项，禁止新旧多开混用或重复条目。
 * @param parsed 已解析的 JSON 对象。
 * @returns 无返回值，格式无效时抛出错误。
 */
export function validatePetMenuConfigPayload(parsed: unknown): void {
  if (!isPlainRecord(parsed) || parsed.version !== 1 || !Array.isArray(parsed.items))
    throw new Error('桌宠右键菜单配置格式或版本无效。');
  /** 允许含旧版双多开与旧版独立图鉴条目的老快照通过校验。 */
  const maxItems = petMenuItemIds.length + legacyPetModelMenuIds.length + 1;
  if (parsed.items.length === 0 || parsed.items.length > maxItems)
    throw new Error('桌宠右键菜单条目数量无效。');
  /** seen 阻止重复条目，hasLegacy/hasUnified 阻止新旧多开项同时存在。 */
  const seen = new Set<string>();
  let hasLegacy = false;
  let hasUnified = false;
  for (const item of parsed.items) {
    if (!isPlainRecord(item)) throw new Error('桌宠右键菜单条目格式无效。');
    const isCurrent =
      typeof item.id === 'string' && petMenuItemIds.some((allowed) => allowed === item.id);
    const isLegacyMulti =
      typeof item.id === 'string' && legacyPetMenuItemIds.some((allowed) => allowed === item.id);
    const isLegacyModel =
      typeof item.id === 'string' && legacyPetModelMenuIds.some((allowed) => allowed === item.id);
    if ((!isCurrent && !isLegacyMulti && !isLegacyModel) || seen.has(item.id as string))
      throw new Error('桌宠右键菜单包含无效或重复条目。');
    if (isLegacyMulti) hasLegacy = true;
    if (item.id === 'multiLaunch') hasUnified = true;
    if (typeof item.visible !== 'boolean') throw new Error('桌宠右键菜单可见性字段无效。');
    if (
      item.label !== undefined &&
      (typeof item.label !== 'string' || item.label.trim().length === 0 || item.label.length > 32)
    )
      throw new Error('桌宠右键菜单名称字段无效。');
    seen.add(item.id as string);
  }
  if (hasLegacy && hasUnified) throw new Error('桌宠右键菜单包含冲突的多开条目。');
}

/**
 * 校验桌宠模型下载源配置，确保仓库名、标签和镜像前缀均符合安全约束。
 * @param parsed 已解析的 JSON 对象。
 * @returns 无返回值，格式无效时抛出错误。
 */
export function validatePetDownloadSourcePayload(parsed: unknown): void {
  if (!isPlainRecord(parsed)) throw new Error('桌宠下载源配置格式无效。');
  if (parsed.version !== undefined && parsed.version !== 1)
    throw new Error('桌宠下载源配置版本无效。');
  if (
    typeof parsed.repo !== 'string' ||
    typeof parsed.releaseTag !== 'string' ||
    typeof parsed.mirrorPrefix !== 'string'
  )
    throw new Error('桌宠下载源字段类型无效。');
  /** repo、tag、mirror 经去空白后按严格格式核验。 */
  const repo = parsed.repo.trim();
  const tag = parsed.releaseTag.trim();
  const hasDot = (seg: string): boolean => seg === '.' || seg === '..';
  if (
    repo.length > 0 &&
    (repo.length > 120 || !githubRepoPattern.test(repo) || repo.split('/').some(hasDot))
  ) {
    throw new Error('桌宠下载源仓库格式无效，应为 owner/repo。');
  }
  if (tag.length > 0 && (!releaseTagPattern.test(tag) || hasDot(tag))) {
    throw new Error('桌宠下载源 Release 标签格式无效。');
  }
  if (parsed.mirrorPrefix.length > 200) {
    throw new Error('桌宠下载源镜像前缀长度超出上限。');
  }
  const mirrorError = validateHttpsMirrorPrefix(parsed.mirrorPrefix);
  if (mirrorError) {
    throw new Error(mirrorError);
  }
}
