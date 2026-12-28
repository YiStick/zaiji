/** @file 校验远程桌崽模型清单结构，严防非法模型路径、非本地静态头像地址与失真渲染参数进入前端状态。 */
import type { PetModelManifestItem } from './pet-catalog';
import { isValidPetModelId } from './pet-model-url';

/** 远程 `pet-catalog.json` / `pet-catalog.signed.json` 内部清单结构。 */
export interface RemotePetCatalog {
  /** 固定清单结构版本。 */
  version: 1;
  /** 可选清单生成时间（ISO 字符串）。 */
  generatedAt?: string;
  /** 全部可下载模型条目。 */
  models: PetModelManifestItem[];
}

/** 单个模型压缩包最大允许字节数（2 GiB）。 */
const MAX_MODEL_ZIP_BYTES = 2 * 1024 * 1024 * 1024;
/** 合法 SHA-256 十六进制摘要正则。 */
const sha256Pattern = /^[a-f0-9]{64}$/i;
/** 合法模型 ZIP 资源文件名白名单正则。 */
const zipAssetFilePattern = /^[A-Za-z0-9][A-Za-z0-9._-]{0,115}\.zip$/i;
/** 合法包内 `.glb` 相对路径白名单正则。 */
const glbRelPathPattern = /^[A-Za-z0-9._-]+(?:\/[A-Za-z0-9._-]+)*\.glb$/i;
/** 合法本地静态位图资源路径白名单正则。 */
const localBitmapPathPattern =
  /^\/assets\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9._-]+\.(?:png|webp|jpe?g|avif)$/i;

/**
 * 校验并清洗本地静态位图路径（仅放行 `/assets/...` 下的位图扩展名，拦截 `//evil`、`data:`、`http:` 与 `..`）。
 * @param value 未知头像或立绘字段。
 * @returns 合规的本地静态位图路径，不合规时返回 `undefined`。
 */
export function sanitizeLocalPetBitmapPath(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (!trimmed || trimmed.includes('..') || !localBitmapPathPattern.test(trimmed)) {
    return undefined;
  }
  return trimmed;
}

/** 校验模型资源文件名是否为无路径穿越的合法 `.zip` 文件名。 */
function isValidZipAssetFile(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    !value.includes('..') &&
    value !== '.' &&
    zipAssetFilePattern.test(value)
  );
}

/** 校验包内模型主文件相对路径是否为合法 `.glb` 路径。 */
function isValidGlbRelPath(value: string): boolean {
  return (
    value.length > 0 &&
    value.length <= 160 &&
    !value.includes('..') &&
    glbRelPathPattern.test(value)
  );
}

/** 过滤并截断可选字符串数组字段，剔除空串与超长项。 */
function optionalSafeStrings(value: unknown, maxItems = 64, maxLen = 120): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  return value
    .filter(
      (item): item is string =>
        typeof item === 'string' && item.trim().length > 0 && item.length <= maxLen,
    )
    .slice(0, maxItems);
}

/**
 * 严格校验远程模型清单响应，跳过结构或数值异常的单个条目而不污染整份目录或打崩渲染。
 * @param raw 已解析的 JSON 未知对象。
 * @returns 校验通过的远程清单。
 */
export function parseRemotePetCatalog(raw: unknown): RemotePetCatalog {
  if (
    typeof raw !== 'object' ||
    raw === null ||
    Array.isArray(raw) ||
    !('version' in raw) ||
    raw.version !== 1 ||
    !('models' in raw) ||
    !Array.isArray(raw.models)
  ) {
    throw new Error('远程模型清单格式或版本无效。');
  }
  if ('kind' in raw && raw.kind != null && raw.kind !== 'zaiji-pet-catalog') {
    throw new Error('远程模型清单类型标识不匹配。');
  }
  const models: PetModelManifestItem[] = [];
  for (const entry of raw.models) {
    if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) continue;
    const item = entry as Record<string, unknown>;
    if (!isValidPetModelId(item.id)) continue;
    if (typeof item.hero !== 'string' || !item.hero.trim() || item.hero.length > 64) continue;
    if (typeof item.skin !== 'string' || !item.skin.trim() || item.skin.length > 64) continue;
    if (!isValidZipAssetFile(item.assetFile)) continue;
    if (
      typeof item.sizeBytes === 'number' &&
      Number.isFinite(item.sizeBytes) &&
      item.sizeBytes > MAX_MODEL_ZIP_BYTES
    ) {
      continue;
    }
    if (item.modelFile != null) {
      if (typeof item.modelFile !== 'string' || !isValidGlbRelPath(item.modelFile)) continue;
    }
    if (
      item.scale != null &&
      (typeof item.scale !== 'number' ||
        !Number.isFinite(item.scale) ||
        item.scale <= 0 ||
        item.scale > 20)
    ) {
      continue;
    }
    if (
      item.yaw != null &&
      (typeof item.yaw !== 'number' ||
        !Number.isFinite(item.yaw) ||
        Math.abs(item.yaw) > Math.PI * 4)
    ) {
      continue;
    }
    if (
      item.floorOffset != null &&
      (typeof item.floorOffset !== 'number' ||
        !Number.isFinite(item.floorOffset) ||
        Math.abs(item.floorOffset) > 50)
    ) {
      continue;
    }
    const sizeBytes =
      typeof item.sizeBytes === 'number' && Number.isFinite(item.sizeBytes) && item.sizeBytes >= 0
        ? Math.floor(item.sizeBytes)
        : 0;
    const sha256 =
      typeof item.sha256 === 'string' && (item.sha256 === '' || sha256Pattern.test(item.sha256))
        ? item.sha256.toLowerCase()
        : '';
    const version =
      typeof item.version === 'string' &&
      item.version.trim().length > 0 &&
      item.version.length <= 40
        ? item.version.trim()
        : '1.0.0';
    const actionCount =
      typeof item.actionCount === 'number' &&
      Number.isFinite(item.actionCount) &&
      item.actionCount >= 0 &&
      item.actionCount <= 500
        ? Math.floor(item.actionCount)
        : undefined;
    models.push({
      id: item.id,
      shikigamiId:
        typeof item.shikigamiId === 'string' && item.shikigamiId.length <= 64
          ? item.shikigamiId
          : undefined,
      hero: item.hero.trim(),
      skin: item.skin.trim(),
      badge: typeof item.badge === 'string' && item.badge.length <= 32 ? item.badge : undefined,
      rarity: typeof item.rarity === 'string' && item.rarity.length <= 32 ? item.rarity : undefined,
      version,
      assetFile: item.assetFile,
      sizeBytes,
      sha256,
      modelFile: typeof item.modelFile === 'string' ? item.modelFile : undefined,
      portrait: sanitizeLocalPetBitmapPath(item.portrait),
      description:
        typeof item.description === 'string' && item.description.length <= 240
          ? item.description
          : undefined,
      actionCount,
      yaw: typeof item.yaw === 'number' ? item.yaw : undefined,
      scale: typeof item.scale === 'number' ? item.scale : undefined,
      floorOffset: typeof item.floorOffset === 'number' ? item.floorOffset : undefined,
      entrance:
        typeof item.entrance === 'string' && item.entrance.length <= 64 ? item.entrance : undefined,
      idleSequence: optionalSafeStrings(item.idleSequence, 64, 64),
      interactions: optionalSafeStrings(item.interactions, 64, 64),
      replies: optionalSafeStrings(item.replies, 32, 160),
    });
  }
  const generatedAt =
    'generatedAt' in raw && typeof raw.generatedAt === 'string' ? raw.generatedAt : undefined;
  return { version: 1, generatedAt, models };
}
