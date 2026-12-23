/** @file 公共御魂卡片：图标、号位、星级、强化等级及三类属性，业务说明与操作由调用方插入。 */
import type { ReactNode } from 'react';
import type { SoulRecord } from '../../../shared/types/account-types';
import { soulPosition, soulStar } from '../souls';
import { soulDisplayIdentity } from '../soul-identity';
import { soulInnateAttrs } from '../soul-innate';
import { SoulIcon } from './SoulIcon';
import { SoulStats } from './SoulStats';
import '../styles/soul-piece-card.css';

/** 公共卡片只负责展示，不读取账号、修改游戏或自行评分。 */
interface SoulPieceCardProps {
  /** 真实御魂记录；缺失时用于展示预设空位。 */
  readonly soul?: SoulRecord;
  /** 调用方已知的号位；未提供时仅从有效装备编号解析。 */
  readonly position?: number | null;
  /** 显式显示精度；未提供时继续使用用户的数字显示设置。 */
  readonly digits?: number;
  /** 紧凑场景用无边框文字展示实读的副属性强化次数。 */
  readonly inlineRolls?: boolean;
  /** 可访问名称、外部布局类与语义容器，不重复绘制另一层卡片。 */
  readonly label?: string;
  readonly className?: string;
  readonly as?: 'article' | 'section';
  /** summary 放置状态和评分，children 放置调用方的说明及操作。 */
  readonly summary?: ReactNode;
  readonly children?: ReactNode;
}

/** 展示同一规范的御魂卡片。@param props 御魂、号位、精度与业务插槽。@returns 已核对身份与属性，未知字段不由强化等级补猜。 */
export function SoulPieceCard({
  soul,
  position,
  digits,
  inlineRolls,
  label,
  className = '',
  as: Container = 'section',
  summary,
  children,
}: SoulPieceCardProps) {
  /** identity、slot、star、level 来自原始字段；固定属性始终与副属性分开展示。 */
  const identity = soul ? soulDisplayIdentity(soul) : null;
  const slot = position ?? soulPosition(soul?.equipId);
  const star = soulStar(soul?.equipId);
  const level = soul?.strongLevel;
  const levelText = level == null ? '—' : `+${level}`;
  const innate = soul ? soulInnateAttrs(soul) : false;
  return (
    <Container
      className={`soul-piece-card ${className}`}
      aria-label={label ?? `${slot ?? '未知'}号位`}
    >
      <header className="soul-piece-heading">
        {soul && identity && (
          <SoulIcon name={identity.name} src={identity.soulIcon} equipId={soul.equipId} />
        )}
        <div className="soul-piece-caption">
          <span className="soul-piece-position">{slot ?? '未知'}号位</span>
          <h3>{identity?.name ?? '无可用御魂记录'}</h3>
          {soul && (
            <span className="soul-piece-star" aria-label={star ? `星级 ${star} 星` : '星级未读取'}>
              {star ? (
                <>
                  <span aria-hidden="true">{'★'.repeat(star)}</span> {star} 星
                </>
              ) : (
                '星级未读取'
              )}
            </span>
          )}
        </div>
        {soul && (
          <span
            className="soul-piece-level"
            aria-label={level == null ? '强化等级未读取' : `强化等级 ${levelText}`}
          >
            {levelText}
          </span>
        )}
      </header>
      {summary}
      {soul ? (
        <div className="soul-piece-attributes">
          <div role="group" aria-label="主属性">
            <h4>主属性</h4>
            <SoulStats attrs={soul.baseAttrs} main digits={digits} />
          </div>
          <div role="group" aria-label="副属性">
            <h4>副属性</h4>
            <SoulStats
              attrs={soul.randomAttrs}
              rolls={soul.randomAttrRolls}
              digits={digits}
              inlineRolls={inlineRolls}
            />
          </div>
          {innate !== false && (
            <div role="group" aria-label="固定属性">
              <h4>固定属性</h4>
              <SoulStats attrs={innate} variant="innate" digits={digits} />
            </div>
          )}
        </div>
      ) : (
        <p>该位置未装备或引用的御魂已不在当前库存。</p>
      )}
      {children}
    </Container>
  );
}
