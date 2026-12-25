/** @file 虚拟定位页右侧悬浮「应用到游戏」面板：顶部标题与收起按钮、中间可滚表单区、底部吸底操作按钮。 */
import { Button, IconButton, Input, NoticeBanner, SectionHeader } from '@zaiji/ui';
import type { GameClient } from '../../shared/types/account-types';
import { ClientPicker } from './ClientPicker';
import { LocationHistoryBar } from './LocationHistoryBar';
import type { WindowResult } from './useVirtualLocation';

/** 右侧应用面板输入契约。 */
export interface LocationApplyPanelProps {
  /** 是否运行在桌面客户端环境。 */
  readonly available: boolean;
  /** 是否正在执行应用或还原。 */
  readonly busy: boolean;
  /** 检测到的游戏窗口列表。 */
  readonly clients: readonly GameClient[];
  /** 当前勾选的窗口 PID 列表。 */
  readonly selected: readonly number[];
  /** 各窗口最近操作结果。 */
  readonly results: Readonly<Record<number, WindowResult>>;
  /** 各窗口当前已读取坐标。 */
  readonly current: Readonly<Record<number, string>>;
  /** 面板级错误提示。 */
  readonly error: string;
  /** 地点备注文本。 */
  readonly note: string;
  /** 纬度输入值。 */
  readonly lat: string;
  /** 经度输入值。 */
  readonly lng: string;
  /** 解析后的有效坐标对象。 */
  readonly position: { readonly lat: number; readonly lng: number } | null;
  /** 是否可发起启用操作。 */
  readonly canOperate: boolean;
  /** 是否可发起恢复原位置操作。 */
  readonly canRestore: boolean;
  /** 更新勾选窗口集合。 */
  readonly onSelectClients: (pids: number[]) => void;
  /** 刷新游戏窗口列表。 */
  readonly onRefreshClients: () => void;
  /** 更新地点备注。 */
  readonly onNoteChange: (value: string) => void;
  /** 更新纬度文本。 */
  readonly onLatChange: (value: string) => void;
  /** 更新经度文本。 */
  readonly onLngChange: (value: string) => void;
  /** 选中历史收藏坐标并居中地图。 */
  readonly onSelectHistory: (label: string, latitude: number, longitude: number) => void;
  /** 应用虚拟定位到选中窗口。 */
  readonly onApply: () => void;
  /** 还原选中窗口原位置。 */
  readonly onRestore: () => void;
  /** 收起右侧应用面板。 */
  readonly onClose: () => void;
}

/**
 * 渲染固定悬浮于地图右侧的应用控制面板，确保多开窗口较多时底部启用/还原按钮仍吸底可达。
 * @param props 窗口状态、坐标表单与操作回调。
 * @returns 右侧悬浮控制面板。
 */
export function LocationApplyPanel({
  available,
  busy,
  clients,
  selected,
  results,
  current,
  error,
  note,
  lat,
  lng,
  position,
  canOperate,
  canRestore,
  onSelectClients,
  onRefreshClients,
  onNoteChange,
  onLatChange,
  onLngChange,
  onSelectHistory,
  onApply,
  onRestore,
  onClose,
}: LocationApplyPanelProps) {
  return (
    <aside
      id="location-apply-panel"
      className="location-float location-apply"
      aria-label="应用到游戏"
    >
      <div className="location-panel-head">
        <SectionHeader size="card" title="应用到游戏" />
        <IconButton label="收起应用面板" size="xs" variant="ghost" icon="close" onClick={onClose} />
      </div>

      <div className="location-apply-body">
        {!available && <NoticeBanner tone="danger">虚拟定位仅在桌面客户端可用。</NoticeBanner>}
        <ClientPicker
          clients={clients}
          selected={selected}
          results={results}
          current={current}
          disabled={!available || busy}
          onSelect={onSelectClients}
          onRefresh={onRefreshClients}
        />
        {error && <NoticeBanner tone="danger">{error}</NoticeBanner>}
        <div className="location-fields">
          <label className="location-note-field">
            地点备注
            <Input
              controlSize="sm"
              value={note}
              onChange={(event) => onNoteChange(event.target.value)}
            />
          </label>
          <div className="location-coords-pair">
            <label>
              纬度
              <Input
                controlSize="sm"
                inputMode="decimal"
                value={lat}
                onChange={(event) => onLatChange(event.target.value)}
              />
            </label>
            <label>
              经度
              <Input
                controlSize="sm"
                inputMode="decimal"
                value={lng}
                onChange={(event) => onLngChange(event.target.value)}
              />
            </label>
          </div>
        </div>
        <LocationHistoryBar
          currentNote={note}
          currentPosition={position}
          onSelectHistory={onSelectHistory}
        />
        <p className="location-hint">WGS84 坐标；高德、百度需先转换。</p>
      </div>

      <div className="location-apply-footer">
        <div className="location-actions">
          <Button size="sm" variant="primary" onClick={onApply} disabled={!canOperate}>
            启用虚拟定位
          </Button>
          <Button size="sm" variant="secondary" onClick={onRestore} disabled={!canRestore}>
            恢复原位置
          </Button>
        </div>
      </div>
    </aside>
  );
}
