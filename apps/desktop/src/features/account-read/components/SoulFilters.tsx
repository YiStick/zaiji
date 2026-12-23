/** @file 御魂列表的强化等级和账号持有套装筛选，消费 @zaiji/ui ChoiceMenu。 */
import { ChoiceMenu, type ChoiceOption } from '@zaiji/ui';
import { AssetImage } from '../../../shared/components/AssetImage';
import type { DataRow } from '../../../shared/types/account-types';
import './soul-filters.css';

/** 御魂筛选器的选项、当前值及更新回调。 */
interface SoulFiltersProps {
  /** 当前账号的御魂行。 */
  rows: DataRow[];
  /** 当前强化等级，all 或 unknown 表示全部或未读取。 */
  level: string;
  /** 当前套装编号，all 或 unknown 表示全部或未读取。 */
  suit: string;
  /** 更新强化等级。 */
  onLevel: (value: string) => void;
  /** 更新套装编号。 */
  onSuit: (value: string) => void;
}

/** 强化等级筛选固定选项。 */
const SOUL_LEVEL_OPTIONS: readonly ChoiceOption[] = [
  { value: 'all', label: '全部等级' },
  ...Array.from({ length: 16 }, (_, value) => ({
    value: String(value),
    label: `+${value}`,
  })),
  { value: 'unknown', label: '等级未读取' },
];

/**
 * 展示强化等级和当前账号持有的套装选项。
 * @param props 筛选值、御魂行及更新回调。
 * @returns 御魂筛选控件。
 */
export function SoulFilters({ rows, level, suit, onLevel, onSuit }: SoulFiltersProps) {
  /** 套装按编号去重，未知名称保留编号以区分不同套装。 */
  const suits = new Map<string, { id: string; name: string; icon?: string }>();
  for (const row of rows) {
    if (row.suitId != null && (typeof row.suitId === 'number' || typeof row.suitId === 'string')) {
      /** id 将数字和字符串套装编号规范为菜单标识，保持同一套装去重。 */
      const id = String(row.suitId);
      suits.set(id, {
        id,
        name: row.name && row.name !== '未识别御魂' ? row.name : `未识别套装（${id}）`,
        icon: row.soulIcon ?? undefined,
      });
    }
  }
  const suitOptions: ChoiceOption[] = [
    { value: 'all', label: '全部套装' },
    ...[...suits.values()]
      .sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'))
      .map((item) => ({
        value: item.id,
        label: item.name,
        leading: item.icon ? (
          <AssetImage src={item.icon} alt="" width={18} height={18} style={{ borderRadius: 4 }} />
        ) : undefined,
      })),
    ...(rows.some((row) => row.suitId == null) ? [{ value: 'unknown', label: '套装未读取' }] : []),
  ];
  return (
    <>
      <div className="soul-suit-filter">
        <ChoiceMenu
          size="sm"
          ariaLabel="御魂套装筛选"
          value={suit}
          onChange={onSuit}
          options={suitOptions}
        />
      </div>
      <ChoiceMenu
        size="sm"
        ariaLabel="御魂强化等级筛选"
        value={level}
        onChange={onLevel}
        options={SOUL_LEVEL_OPTIONS}
      />
    </>
  );
}
