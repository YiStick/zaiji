/** @file 按数据分类渲染账号表格单元格，保留御魂、品级字形、头像及技能的专用显示。 */
import { lazy, Suspense } from 'react';
import { RarityBadge, ShikigamiAvatar, type GameRarity } from '@zaiji/game-assets';
import type { DataRow } from '../../../shared/types/account-types';
import { RealmCardIdentity } from '../../assets/RealmCardIdentity';
import { SoulIdentity, SoulStats } from '../../souls/display';
import { format } from '../model/view-config';

const VALID_RARITIES: ReadonlySet<string> = new Set(['UR', 'SP', 'SSR', 'SR', 'R', 'N', 'SSN']);

/** HeroSkillCell 仅在渲染技能列时加载；module 是异步返回的技能模块，不提前载入资料。 */
const HeroSkillCell = lazy(() =>
  import('./HeroSkillCell').then((module) => ({ default: module.HeroSkillCell })),
);

/** 单元格的分类、列字段与当前行。 */
interface DataTableCellProps {
  /** 当前数据分类。 */
  tab: string;
  /** 当前列的字段名。 */
  field: string;
  /** 已转换的账号展示行，未知字段仍需按实际类型处理。 */
  row: DataRow;
}

/**
 * 选择当前字段的展示方式，保持未读取值和延迟加载状态。
 * @param props 分类 tab、列字段 field 与当前数据行 row。
 * @returns 单元格内容；表格的 td 结构由上层统一提供。
 */
export function DataTableCell({ tab, field, row }: DataTableCellProps) {
  if (tab === 'realm_cards' && field === 'name') {
    const star = typeof row.star === 'number' ? row.star : undefined;
    return <RealmCardIdentity name={row.name || '未知结界卡'} star={star} />;
  }
  if (tab === 'items' && field === 'name' && !row.name) {
    return <span className="resource-name-unknown">名称未识别</span>;
  }
  if (tab === 'souls' && field === 'name') {
    return <SoulIdentity row={{ ...row, name: row.name ?? '未识别御魂' }} />;
  }
  if (tab === 'souls' && field === 'star') {
    return row.star == null ? '未知' : `${row.star} 星`;
  }
  if (tab === 'souls' && (field === 'baseAttrs' || field === 'randomAttrs')) {
    return (
      <SoulStats
        attrs={field === 'baseAttrs' ? row.baseAttrsRaw : row.randomAttrsRaw}
        main={field === 'baseAttrs'}
        rolls={row.randomAttrRolls}
      />
    );
  }
  if (field === 'avatar' && row.avatar) {
    return <ShikigamiAvatar src={row.avatar} name={row.canonicalName ?? '未知式神'} />;
  }
  if (tab === 'heroes' && field === 'rarity' && typeof row.rarity === 'string') {
    const upper = row.rarity.toUpperCase();
    if (VALID_RARITIES.has(upper)) {
      return <RarityBadge rarity={upper as GameRarity} size="sm" />;
    }
  }
  if (tab === 'heroes' && field === 'skills' && row.heroId != null) {
    return (
      <Suspense fallback={<span role="status">加载技能资料…</span>}>
        <HeroSkillCell row={{ ...row, heroId: row.heroId }} />
      </Suspense>
    );
  }
  return format(field, row[field], row);
}
