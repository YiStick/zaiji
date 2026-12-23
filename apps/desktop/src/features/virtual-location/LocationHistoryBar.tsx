/** @file 虚拟定位坐标历史记忆条：持久化最近收藏坐标并支持一键回填居中。 */
import { useState } from 'react';
import { Badge, Button } from '@zaiji/ui';
import { validCoordinate } from './location-search';

/** 虚拟定位历史存储键。 */
export const LOCATION_HISTORY_STORAGE_KEY = 'zaiji.location-history-v2';

/** 单条历史坐标记录。 */
export interface SavedLocationEntry {
  readonly id: string;
  readonly label: string;
  readonly lat: number;
  readonly lng: number;
}

function readLocationHistory(): SavedLocationEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(LOCATION_HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is SavedLocationEntry => {
        if (typeof item !== 'object' || item === null) return false;
        const r = item as Record<string, unknown>;
        return (
          typeof r.id === 'string' &&
          typeof r.label === 'string' &&
          typeof r.lat === 'number' &&
          typeof r.lng === 'number' &&
          validCoordinate(r.lat, r.lng)
        );
      })
      .slice(0, 6);
  } catch {
    return [];
  }
}

function writeLocationHistory(items: readonly SavedLocationEntry[]): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(LOCATION_HISTORY_STORAGE_KEY, JSON.stringify(items.slice(0, 6)));
  } catch {
    // 存储配额受限时保留内存态
  }
}

/** LocationHistoryBar 组件属性。 */
export interface LocationHistoryBarProps {
  readonly currentNote: string;
  readonly currentPosition: { readonly lat: number; readonly lng: number } | null;
  readonly onSelectHistory: (label: string, lat: number, lng: number) => void;
}

/** 渲染最近收藏的坐标胶囊列表与保存/清空操作。 */
export function LocationHistoryBar({
  currentNote,
  currentPosition,
  onSelectHistory,
}: LocationHistoryBarProps) {
  const [items, setItems] = useState<SavedLocationEntry[]>(() => readLocationHistory());

  function saveCurrent(): void {
    if (!currentPosition) return;
    const label =
      currentNote.trim() || `${currentPosition.lat.toFixed(3)},${currentPosition.lng.toFixed(3)}`;
    const id = `${currentPosition.lat.toFixed(5)}_${currentPosition.lng.toFixed(5)}`;
    const next: SavedLocationEntry[] = [
      { id, label, lat: currentPosition.lat, lng: currentPosition.lng },
      ...items.filter((x) => x.id !== id),
    ].slice(0, 6);
    setItems(next);
    writeLocationHistory(next);
  }

  function clearHistory(): void {
    setItems([]);
    writeLocationHistory([]);
  }

  return (
    <div className="location-history-bar" aria-label="坐标历史记录">
      <div className="location-history-head">
        <span>坐标历史</span>
        <div className="location-history-btns">
          <Button size="sm" variant="secondary" disabled={!currentPosition} onClick={saveCurrent}>
            收藏当前坐标
          </Button>
          {items.length > 0 && (
            <Button size="sm" variant="ghost" onClick={clearHistory}>
              清空历史
            </Button>
          )}
        </div>
      </div>
      {items.length === 0 ? (
        <Badge tone="neutral">暂无收藏坐标</Badge>
      ) : (
        <div className="location-history-chips">
          {items.map((entry) => (
            <Button
              key={entry.id}
              size="xs"
              variant="secondary"
              shape="pill"
              className="location-history-chip"
              onClick={() => onSelectHistory(entry.label, entry.lat, entry.lng)}
            >
              {entry.label}
            </Button>
          ))}
        </div>
      )}
    </div>
  );
}
