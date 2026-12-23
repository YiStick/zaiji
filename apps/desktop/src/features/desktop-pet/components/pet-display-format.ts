/** @file 桌崽界面展示用纯格式化与图鉴筛选排序工具。 */
import collaborations from '../../../shared/catalog/data/collaborations.json';
import type { PetCharacterId } from '../model/pet-catalog';
import type { PetShikigamiEntry } from '../model/pet-shikigami-catalog';
import type { InstalledPetModel, PetDownloadProgress } from '../services/pet-model-bridge';
import type { PetRarityFilter, PetStatusFilter } from './PetFilterBar';

/** 联动式神编号集合，供图鉴稀有度筛选条的「联动」胶囊复用。 */
const collaborationIdSet = new Set<string>(Object.keys(collaborations));

/** 判断式神编号是否属于联动式神。@param shikigamiId 图鉴式神编号。@returns 是否为联动式神。 */
export function isCollaborationShikigami(shikigamiId: string): boolean {
  return collaborationIdSet.has(shikigamiId);
}

/** 将字节数格式化为易读的体积文本。@param bytes 字节数。@returns 带单位的体积字符串。 */
export function formatPetBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 MB';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** 将模型来源标识转换为面向用户的中文说明。@param source 元数据来源字符串。@returns 中文来源标签。 */
export function formatPetSource(source: string | undefined): string {
  if (!source) return '未下载';
  if (source === 'local-dev' || source === 'dev-import') return '本机测试素材';
  if (source === 'web-preview') return '网页预览';
  if (source === 'github-release' || source.startsWith('http')) return 'GitHub 远程下载';
  return source;
}

/** 计算下载进度百分比与阶段文案。@param progress 流式下载进度事件。@returns 百分比与展示文案。 */
export function formatDownloadProgress(progress: PetDownloadProgress): {
  percent: number;
  label: string;
} {
  if (progress.stage === 'verifying') return { percent: 92, label: '正在校验完整性…' };
  if (progress.stage === 'extracting') return { percent: 97, label: '正在解压模型包…' };
  if (progress.stage === 'done') return { percent: 100, label: '下载完成' };
  const total = progress.totalBytes ?? 0;
  const percent =
    total > 0 ? Math.min(90, Math.round((progress.downloadedBytes / total) * 100)) : 0;
  return {
    percent,
    label: total > 0 ? `下载中 ${percent}%` : `已下载 ${formatPetBytes(progress.downloadedBytes)}`,
  };
}

/** 图鉴筛选与排序输入参数。 */
interface FilterPetEntriesInput {
  readonly entries: readonly PetShikigamiEntry[];
  readonly installedMap: Readonly<Record<string, InstalledPetModel>>;
  readonly activeId: PetCharacterId | null;
  readonly rarity: PetRarityFilter;
  readonly status: PetStatusFilter;
  readonly query: string;
}

/**
 * 按稀有度、本地下载状态与名称关键词过滤式神图鉴，并将当前使用与已下载式神排在前面。
 * @param input 图鉴列表、本地状态与筛选条件。
 * @returns 筛选并排序后的式神条目数组。
 */
export function filterPetEntries({
  entries,
  installedMap,
  activeId,
  rarity,
  status,
  query,
}: FilterPetEntriesInput): PetShikigamiEntry[] {
  const keyword = query.trim().toLowerCase();
  return entries
    .filter((entry) => {
      if (rarity === 'collab' && !isCollaborationShikigami(entry.shikigamiId)) return false;
      if (rarity !== 'all' && rarity !== 'collab' && entry.rarity !== rarity) return false;
      const hasInstalled = entry.skins.some((s) => Boolean(installedMap[s.id]));
      if (status === 'installed' && !hasInstalled) return false;
      if (status === 'not-installed' && hasInstalled) return false;
      if (!keyword) return true;
      return (
        entry.name.toLowerCase().includes(keyword) ||
        entry.skins.some((skin) => skin.name.toLowerCase().includes(keyword))
      );
    })
    .sort((a, b) => {
      const aActive = a.skins.some((s) => s.id === activeId && Boolean(installedMap[s.id]));
      const bActive = b.skins.some((s) => s.id === activeId && Boolean(installedMap[s.id]));
      if (aActive !== bActive) return aActive ? -1 : 1;
      const aInstalled = a.skins.some((s) => Boolean(installedMap[s.id]));
      const bInstalled = b.skins.some((s) => Boolean(installedMap[s.id]));
      if (aInstalled !== bInstalled) return aInstalled ? -1 : 1;
      return 0;
    });
}
