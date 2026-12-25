/** @file 6 槽位御魂明细卡：展示套装图标、星级、强化等级、主副属性、强化次数与首领固有属性。 */
import { memo, useState } from 'react';
import soulCatalog from '../../../shared/catalog/data/soul-catalog.json';
import { AssetImage } from '../../../shared/components/AssetImage';
import { useNumberFormat } from '../../../shared/hooks/useNumberFormat';
import type { SoulRecord } from '../../../shared/types/account-types';
import { SoulStats } from '../../souls/display';
import { soulStar } from '../../souls/souls';
import { singleBonusText } from '../model/single-bonus';

/** 已核对的套装编号及名称。 */
const soulNames: Readonly<Record<string, string>> = soulCatalog;

/** 单件御魂展示输入。 */
interface CalculatorSoulPieceProps {
  /** 原始御魂记录及一至六号位。 */
  readonly soul: SoulRecord;
  readonly position: number;
}

/** 展示单槽位御魂明细，图标统一经 AssetImage 加载并带显式宽高。 */
export const CalculatorSoulPiece = memo(function CalculatorSoulPiece({
  soul,
  position,
}: CalculatorSoulPieceProps) {
  const { digits } = useNumberFormat();
  const [failedId, setFailedId] = useState<string | null>(null);
  const suitKey = String(soul.suitId ?? '');
  const catalogName = soulNames[suitKey];
  const displayName = soul.name || catalogName || '未识别御魂';
  const iconSrc = catalogName ? `/assets/souls/${suitKey}.png` : null;
  const star = soulStar(soul.equipId);
  const levelText = soul.strongLevel == null ? null : `+${soul.strongLevel}`;
  const innate = singleBonusText(soul, digits);
  const showIcon = !!iconSrc && failedId !== iconSrc;

  return (
    <article className="sc-piece-card" aria-label={`${position} 号位 ${displayName}`}>
      <div className="sc-piece-head">
        {showIcon ? (
          <AssetImage
            className="sc-piece-icon"
            src={iconSrc}
            alt={`${displayName}头像`}
            width={28}
            height={28}
            loading="lazy"
            onError={() => setFailedId(iconSrc)}
          />
        ) : (
          <span
            className="sc-piece-icon sc-piece-icon-fallback"
            aria-label={`${displayName}头像不可用`}
          >
            ?
          </span>
        )}
        <div className="sc-piece-title">
          <strong>{displayName}</strong>
          <small>
            {position} 号位{star ? ` · ${star}★` : ''}
          </small>
        </div>
        {levelText && <span className="sc-piece-lv">{levelText}</span>}
      </div>
      <SoulStats main attrs={soul.baseAttrs} />
      <SoulStats attrs={soul.randomAttrs} rolls={soul.randomAttrRolls} />
      {innate && <p className="sc-piece-innate">固有属性：{innate}</p>}
    </article>
  );
});
