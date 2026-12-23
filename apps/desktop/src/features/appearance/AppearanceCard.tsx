/** @file 单个外观卡片，复用 @zaiji/ui Badge 展示持有状态与标签并处理素材缺失。 */
import { useState } from 'react';
import { Badge } from '@zaiji/ui';
import { AssetImage } from '../../shared/components/AssetImage';
import type { AssetItem } from '../../shared/types/asset-types';
import type { AppearanceEntry } from './catalog';
import type { Ownership } from './ownership';
import { popularityFrames } from './ownership';

/** AppearanceCard 的输入与交互契约，各字段保留业务说明。 */
interface AppearanceCardProps {
  entry: AppearanceEntry;
  ownership: Ownership;
  item?: AssetItem;
}

/**
 * 渲染外观图片、名称和状态。
 * @param props 外观资料与当前账号持有状态。
 * @returns 外观卡片。
 */
export function AppearanceCard({ entry, ownership, item }: AppearanceCardProps) {
  /** failed 标记本地图片加载失败，显示可识别的占位。 */
  const [failed, setFailed] = useState(false);
  /** scenic 区分横向场景，庭院与战斗主题以完整大图展示。 */
  const scenic = entry.kind === 'yard' || entry.kind === 'battle';
  /** expiry 是游戏记录的 Unix 秒，按中国时间展示。 */
  const expiry =
    typeof item?.expiresAt === 'number' && Number.isFinite(item.expiresAt)
      ? new Intl.DateTimeFormat('zh-CN', {
          timeZone: 'Asia/Shanghai',
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
          hour12: false,
        }).format(item.expiresAt * 1000)
      : null;
  /** artwork 复用公共发布映射与失败占位，场景大图不另发原 PNG 请求。 */
  const artwork =
    entry.imageSource && !failed ? (
      <AssetImage
        src={`/assets/cosmetics/${entry.kind}-${entry.id}.png`}
        alt={scenic ? `${entry.name}预览` : ''}
        loading="lazy"
        onError={() => setFailed(true)}
      />
    ) : (
      <span className="appearance-no-image">暂无图片</span>
    );
  return (
    <article className={`appearance-card ${scenic ? 'appearance-scene-card ' : ''}${ownership}`}>
      {scenic ? <div className="appearance-scene-artwork">{artwork}</div> : artwork}
      <div className="appearance-card-info">
        <strong>{entry.name}</strong>
        {entry.ownerName && <p>{entry.ownerName}</p>}
        <Badge
          className="appearance-status"
          tone={ownership === 'owned' ? 'success' : ownership === 'missing' ? 'neutral' : 'warning'}
        >
          {ownership === 'owned' ? '已持有' : ownership === 'missing' ? '未持有' : '状态未读取'}
        </Badge>
        {expiry && <p>有效期至 {expiry}</p>}
        {entry.kind === 'frame' && popularityFrames[entry.id] && (
          <p>人气达到 {popularityFrames[entry.id].toLocaleString()} 解锁</p>
        )}
        {entry.tags && entry.tags.length > 0 && (
          <div className="appearance-tags">
            {entry.tags.map((tag) => (
              <Badge key={tag} tone="brand">
                {tag}
              </Badge>
            ))}
          </div>
        )}
      </div>
    </article>
  );
}
