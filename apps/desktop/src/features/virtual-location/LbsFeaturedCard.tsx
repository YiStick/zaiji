/** @file 当期 LBS 活动高亮卡片：展示进行中/即将开启徽章、日期、一键定位地点按钮或全国门店公告说明。 */
import { Button } from '@zaiji/ui';
import type { DynamicLbsItem, DynamicLbsSpot } from './lbs-events';

/** LbsFeaturedCard 的输入与选点契约。 */
interface LbsFeaturedCardProps {
  readonly item: DynamicLbsItem;
  readonly resolvingKey: string | null;
  readonly onPickSpot: (spot: DynamicLbsSpot, spotKey: string) => void;
}

/** 将 YYYY-MM-DD 格式化为 MM/DD。@param day 北京日期串。@returns 月日短格式。 */
function shortMonthDay(day: string): string {
  return day.length >= 10 ? day.slice(5, 10).replace('-', '/') : day;
}

/** 生成当期活动日期区间文案。@param item LBS 活动项。@returns 如 `11/27–11/30` 或 `11/27`。 */
function formatDateRange(item: DynamicLbsItem): string {
  const start = shortMonthDay(item.start);
  if (!item.end || item.end === item.start) return start;
  return `${start}–${shortMonthDay(item.end)}`;
}

/**
 * 渲染单张置顶高亮 LBS 活动卡片：有具体地点时展示一键定位按钮，全国多门店时展示说明与公告链接。
 * @param props 活动数据、当前地理编码加载态与选点回调。
 * @returns 高亮活动卡片。
 */
export function LbsFeaturedCard({ item, resolvingKey, onPickSpot }: LbsFeaturedCardProps) {
  return (
    <article className="location-lbs-card">
      <header className="location-lbs-card-head">
        <span className={`location-lbs-badge location-lbs-badge--${item.status}`}>
          {item.status === 'active' ? '进行中' : '即将开启'}
        </span>
        <strong className="location-lbs-card-title">{item.title}</strong>
        <span className="location-lbs-date">{formatDateRange(item)}</span>
      </header>
      {item.spots.length > 0 ? (
        <div className="location-lbs-spots">
          {item.spots.map((spot) => {
            const spotKey = `${item.id}:${spot.name}`;
            const busy = resolvingKey === spotKey;
            return (
              <Button
                key={spotKey}
                size="xs"
                variant="secondary"
                className="location-lbs-spot-btn"
                disabled={resolvingKey !== null && spot.coords === null}
                onClick={() => onPickSpot(spot, spotKey)}
              >
                {busy ? '定位中…' : spot.name}
              </Button>
            );
          })}
        </div>
      ) : (
        <div className="location-lbs-fallback">
          <span className="location-lbs-detail">
            {item.detail || '该活动为多门店/范围开放，可搜索附近门店或选择下方常用城市。'}
          </span>
          <a className="location-lbs-link" href={item.noticeUrl} target="_blank" rel="noreferrer">
            查看官方公告
          </a>
        </div>
      )}
    </article>
  );
}
