/** @file 委托 @zaiji/game-assets ResourceCounter 与 @zaiji/ui Card 展示单项资源（含限时道具）。 */
import { GameAssetIcon, ResourceCounter } from '@zaiji/game-assets';
import { Badge, Card } from '@zaiji/ui';
import type { AssetItem } from '../../../shared/types/asset-types';
import { resourceIcon } from '../model/resource-icons';
import { isTimeLimited, timedDeadline } from '../model/timed-resources';

/** ResourceCard 的输入与交互契约，各字段保留业务说明。 */
interface ResourceCardProps {
  readonly name: string;
  readonly item?: AssetItem;
  readonly unavailable?: boolean;
  readonly readFailed?: boolean;
}

/**
 * 渲染资源卡片，未读取、读取失败与未匹配分别诚实标出，绝不推断数量或编号。
 * @param props 资源名称、可选的已读取条目及列表未读取/读取失败标记。
 * @returns 资源卡片。
 */
export function ResourceCard({
  name,
  item,
  unavailable = false,
  readFailed = false,
}: ResourceCardProps) {
  const icon = resourceIcon(name);
  const limited = Boolean(item && isTimeLimited(item));
  const deadline = item && limited ? timedDeadline(item.description) : null;
  const hasFiniteAmount = Boolean(item && Number.isFinite(item.amount));

  if (item && !limited) {
    return hasFiniteAmount ? (
      <ResourceCounter label={name} iconSrc={icon} state="ready" value={item.amount} />
    ) : (
      <ResourceCounter label={name} iconSrc={icon} state="unknown" />
    );
  }
  if (!item && readFailed) {
    return <ResourceCounter label={name} iconSrc={icon} state="failed" />;
  }
  if (!item && unavailable) {
    return <ResourceCounter label={name} iconSrc={icon} state="unread" />;
  }

  return (
    <Card className="resource-card" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
      <GameAssetIcon src={icon} alt={name} size="lg" />
      <div className="resource-card-content" style={{ minWidth: 0, flex: 1 }}>
        <div style={{ fontSize: 'var(--z-type-meta)', color: 'var(--z-text-2)' }}>{name}</div>
        {item ? (
          <strong
            className="z-num"
            style={{ fontSize: 'var(--z-type-section)', color: 'var(--z-text-1)' }}
          >
            {hasFiniteAmount ? item.amount.toLocaleString() : '未知'}
          </strong>
        ) : (
          <strong className="resource-missing" style={{ color: 'var(--z-text-3)', fontSize: 13 }}>
            未匹配
          </strong>
        )}
        {item && limited && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 4 }}>
            {item.variant && <Badge tone="accent">{item.variant}</Badge>}
            <Badge tone="warning">{deadline ? `有效期至 ${deadline}` : '有效期未读取'}</Badge>
          </div>
        )}
      </div>
    </Card>
  );
}
