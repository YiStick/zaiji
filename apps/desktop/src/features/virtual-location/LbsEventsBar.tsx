/** @file 虚拟定位页动态 LBS 活动高亮面板与时间倒排快捷地点条，复用工作台周三官网公告同步源。 */
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Button } from '@zaiji/ui';
import { beijingDay } from '../../shared/time/beijing-date';
import { canFetchOfficialNotices, officialNoticeStore } from '../workbench/official-notices';
import {
  buildDynamicLbsItems,
  collectEndedLbsSpots,
  resolveLbsSpot,
  shortLbsMonthDay,
  type DynamicLbsSpot,
} from './lbs-events';
import { LbsFeaturedCard } from './LbsFeaturedCard';
import { locationPresets } from './location-presets';
import { bumpLocationSelectionEpoch, getLocationSelectionEpoch } from './location-service';
import './location-lbs.css';

/** LbsEventsBar 的选点与回退搜索契约。 */
interface LbsEventsBarProps {
  /** 选中内置地标、地理编码结果或常用城市时填入坐标并居中地图。 */
  readonly onSelectPlace: (name: string, lat: number, lng: number) => void;
  /** 新地标地理编码未命中时回填搜索框并给出明确中文提示。 */
  readonly onFallbackQuery: (query: string, notice: string) => void;
}

/** 生成顶部状态摘要文案。 */
function buildStatusText(
  activeCount: number,
  upcomingCount: number,
  checkedAt: number | null,
  phase: 'idle' | 'checking' | 'waiting' | 'failed',
): string {
  if (phase === 'failed') return '官网公告同步失败，可稍后重试';
  if (activeCount > 0 || upcomingCount > 0) {
    const parts = [
      ...(activeCount > 0 ? [`${activeCount} 个进行中`] : []),
      ...(upcomingCount > 0 ? [`${upcomingCount} 个即将开启`] : []),
    ];
    return parts.join(' · ');
  }
  const syncSuffix = checkedAt ? ` · 上次同步 ${shortLbsMonthDay(beijingDay(checkedAt))}` : '';
  return phase === 'waiting'
    ? `本周周三公告尚未发布${syncSuffix}`
    : `本周公告暂无新 LBS 活动${syncSuffix}`;
}

/** 渲染动态 LBS 活动高亮卡片与时间倒排地点条；带单调请求序号与卸载守卫防慢解析竞态覆盖。 */
export function LbsEventsBar({ onSelectPlace, onFallbackQuery }: LbsEventsBarProps) {
  const noticeState = useSyncExternalStore(
    officialNoticeStore.subscribe,
    officialNoticeStore.getSnapshot,
    officialNoticeStore.getSnapshot,
  );
  const [resolvingKey, setResolvingKey] = useState<string | null>(null);
  const mountedRef = useRef(true);
  const resolvingRef = useRef(false);
  const pickSeqRef = useRef(0);
  const today = beijingDay(Date.now());
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const items = useMemo(
    () => buildDynamicLbsItems(noticeState.notices, today),
    [noticeState.notices, today],
  );
  const highlighted = useMemo(
    () => items.filter((item) => item.status === 'active' || item.status === 'upcoming'),
    [items],
  );
  const endedSpots = useMemo(() => collectEndedLbsSpots(items), [items]);
  const activeCount = highlighted.filter((item) => item.status === 'active').length;
  const checking = noticeState.phase === 'checking';
  const canRefresh = canFetchOfficialNotices() || import.meta.env.MODE === 'test';
  const statusText = buildStatusText(
    activeCount,
    highlighted.length - activeCount,
    noticeState.checkedAt,
    noticeState.phase,
  );

  /** 直接选中内置精确坐标地点，并递增序号与共享选点世代号作废任何在途慢地理编码。 */
  const commitImmediatePlace = (name: string, lat: number, lng: number): void => {
    ++pickSeqRef.current;
    bumpLocationSelectionEpoch();
    resolvingRef.current = false;
    setResolvingKey(null);
    onSelectPlace(name, lat, lng);
  };

  /** 处理任意 LBS 地点点击：命中内置坐标秒定位，否则自动地理编码并在失败时回填搜索框。 */
  async function handlePickSpot(spot: DynamicLbsSpot, spotKey: string): Promise<void> {
    if (spot.coords) return commitImmediatePlace(spot.name, spot.coords.lat, spot.coords.lng);
    if (resolvingRef.current) return;
    const seq = ++pickSeqRef.current;
    const epoch = bumpLocationSelectionEpoch();
    resolvingRef.current = true;
    setResolvingKey(spotKey);
    try {
      const resolved = await resolveLbsSpot(spot.name);
      if (
        !mountedRef.current ||
        seq !== pickSeqRef.current ||
        getLocationSelectionEpoch() !== epoch
      ) {
        return;
      }
      if (resolved) onSelectPlace(resolved.name || spot.name, resolved.lat, resolved.lng);
      else {
        onFallbackQuery(
          spot.name,
          `未自动解析到「${spot.name}」的坐标，已填入搜索框，可微调关键词或粘贴“纬度, 经度”。`,
        );
      }
    } catch {
      if (
        mountedRef.current &&
        seq === pickSeqRef.current &&
        getLocationSelectionEpoch() === epoch
      ) {
        onFallbackQuery(
          spot.name,
          `解析「${spot.name}」坐标失败，已填入搜索框，请稍后重试或手动搜索。`,
        );
      }
    } finally {
      if (seq === pickSeqRef.current) {
        resolvingRef.current = false;
        if (mountedRef.current) setResolvingKey(null);
      }
    }
  }

  return (
    <section className="location-lbs" aria-label="LBS 活动与常用地点">
      <div className="location-lbs-head">
        <div className="location-lbs-meta">
          <strong className="location-lbs-title">LBS 活动与常用地点</strong>
          <span className="location-lbs-status" role="status">
            {statusText}
          </span>
        </div>
        <Button
          size="xs"
          variant="secondary"
          className="location-lbs-sync"
          disabled={checking || !canRefresh}
          title={
            canRefresh ? '立即拉取最新周三官网公告并刷新 LBS 活动' : '仅桌面客户端支持同步官网'
          }
          onClick={() => void officialNoticeStore.refresh(true)}
        >
          {checking ? '同步中…' : '同步周三公告'}
        </Button>
      </div>
      {highlighted.length > 0 && (
        <div className="location-lbs-featured" aria-label="当期 LBS 活动">
          {highlighted.map((item) => (
            <LbsFeaturedCard
              key={item.id}
              item={item}
              resolvingKey={resolvingKey}
              onPickSpot={(spot, key) => void handlePickSpot(spot, key)}
            />
          ))}
        </div>
      )}
      <div className="location-presets" aria-label="常用位置">
        {endedSpots.map((entry) => (
          <Button
            key={entry.key}
            size="auto"
            variant="secondary"
            className="location-preset-ended"
            title={`${entry.eventTitle}（往期 ${entry.dateLabel}）`}
            disabled={resolvingKey !== null && entry.spot.coords === null}
            onClick={() => void handlePickSpot(entry.spot, entry.key)}
          >
            <span>{resolvingKey === entry.key ? '定位中…' : entry.spot.name}</span>
            <small className="location-preset-tag">往期 {entry.dateLabel}</small>
          </Button>
        ))}
        {locationPresets.map((item) => (
          <Button
            key={item.name}
            size="xs"
            variant="secondary"
            onClick={() => commitImmediatePlace(item.name, item.lat, item.lng)}
          >
            {item.name}
          </Button>
        ))}
      </div>
    </section>
  );
}
