/**
 * @file 以图鉴卡片显示式神碎片的头像、名称、稀有度和数量。
 */
import { GAME_RARITY_STYLES, RarityBadge, ShikigamiAvatar } from '@zaiji/game-assets';
import type { DataRow } from '../../../shared/types/account-types';

/** FragmentGrid 的输入与交互契约，各字段保留业务说明。 */
interface FragmentGridProps {
  /** 经过筛选和分页的碎片记录。 */
  rows: DataRow[];
  /** 皮肤立绘使用完整比例展示。 */
  skin?: boolean;
}

/**
 * 显示当前页的碎片卡片。
 * @param props 经过筛选和分页的碎片记录。
 * @returns 碎片卡片网格。
 */
export function FragmentGrid({ rows, skin = false }: FragmentGridProps) {
  return (
    <div className={`fragment-grid${skin ? ' skin-fragment-grid' : ''}`}>
      {rows.map((row, index) => (
        <article className="fragment-card" key={row.id ?? index}>
          <ShikigamiAvatar
            src={row.avatar}
            name={row.name ?? '未知式神'}
            className={skin ? 'skin-fragment-image' : 'fragment-avatar'}
          />
          {!skin && row.rarity && Object.hasOwn(GAME_RARITY_STYLES, row.rarity) ? (
            <RarityBadge rarity={row.rarity} size="sm" />
          ) : (
            <span className="fragment-rarity">{row.rarity ?? '稀有度未知'}</span>
          )}
          <strong className="fragment-name">{row.name}</strong>
          <span className="fragment-amount">
            <b>{row.amount}</b> 片
          </span>
        </article>
      ))}
    </div>
  );
}
