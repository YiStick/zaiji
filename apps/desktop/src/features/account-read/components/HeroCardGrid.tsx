/** @file 委托 @zaiji/game-assets ShikigamiCard 渲染游戏资产页的式神卡片网格视图。 */
import { ShikigamiCard, type GameRarity } from '@zaiji/game-assets';
import { ResponsiveGrid } from '@zaiji/ui';
import type { DataRow } from '../../../shared/types/account-types';

const VALID_RARITIES: ReadonlySet<string> = new Set(['UR', 'SP', 'SSR', 'SR', 'R', 'N', 'SSN']);

/** 将读取到的稀有度字符串安全收口为 GameRarity。 */
function toGameRarity(raw: unknown): GameRarity {
  const upper = typeof raw === 'string' ? raw.toUpperCase() : '';
  return VALID_RARITIES.has(upper) ? (upper as GameRarity) : 'N';
}

/** 从读取到的技能数组中提取三元组技能等级（未知则返回 undefined）。 */
function extractSkillLevels(skills: unknown): readonly [number, number, number] | undefined {
  if (!Array.isArray(skills) || skills.length < 3) return undefined;
  const levels = skills.slice(0, 3).map((item) => {
    if (typeof item === 'number' && Number.isFinite(item)) return item;
    if (item && typeof item === 'object' && 'level' in item) {
      const lv = (item as { level?: unknown }).level;
      return typeof lv === 'number' && Number.isFinite(lv) ? lv : 1;
    }
    return 1;
  });
  return [levels[0] ?? 1, levels[1] ?? 1, levels[2] ?? 1];
}

/** HeroCardGrid 的输入契约。 */
export interface HeroCardGridProps {
  /** 当前分页的式神行列表。 */
  readonly rows: readonly DataRow[];
}

/** 渲染采用 @zaiji/game-assets ShikigamiCard 的式神卡片网格。 */
export function HeroCardGrid({ rows }: HeroCardGridProps) {
  return (
    <ResponsiveGrid preset="cards" className="account-hero-card-grid">
      {rows.map((row, index) => (
        <ShikigamiCard
          key={String(row.heroUid ?? row.heroId ?? index)}
          heroId={String(row.heroId ?? '')}
          name={String(row.name ?? row.canonicalName ?? '未知式神')}
          rarity={toGameRarity(row.rarity)}
          star={typeof row.star === 'number' ? row.star : 0}
          level={typeof row.level === 'number' ? row.level : 0}
          skillLevels={extractSkillLevels(row.skills)}
          avatarSrc={typeof row.avatar === 'string' ? row.avatar : null}
        />
      ))}
    </ResponsiveGrid>
  );
}
