/** @file 工具箱中的虚拟定位页：单行 studio-bar 顶条集成说明气泡与面板开关，下方为 100% 全出血地图画布。 */
import { useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Badge, Button, HelpTooltip, UiIcon } from '@zaiji/ui';
import { PageFrame } from '../../shared/components/PageFrame';
import { pageDefinitions } from '../../shared/page-definitions';
import { beijingDay } from '../../shared/time/beijing-date';
import { officialNoticeStore } from '../workbench/official-notices';
import { buildDynamicLbsItems } from './lbs-events';
import { LocationApplyPanel } from './LocationApplyPanel';
import { LocationMap } from './LocationMap';
import { LocationSearchPanel } from './LocationSearchPanel';
import { validCoordinate } from './location-search';
import { useLocationPanels } from './useLocationPanels';
import { usePlaceSearch } from './usePlaceSearch';
import { useVirtualLocation } from './useVirtualLocation';
import './virtual-location.css';
import './virtual-location-controls.css';
import './location-20.css';

/** 收进标题旁悬停说明气泡的简明使用须知。 */
const LOCATION_HELP_LINES = [
  '仅作用于所选游戏窗口，可随时还原为原始定位。',
  '关闭此页面后定位仍继续生效，游戏退出后自动结束。',
  '游戏重新获取位置或切换角色后，需重新应用或重启窗口。',
] as const;

/** 提供全屏地图选点、按需开关的搜索与动态 LBS 浮层、右侧游戏窗口应用面板。@returns 虚拟定位界面。 */
export function VirtualLocationPage() {
  const state = useVirtualLocation();
  const { lat, lng, selected, busy, available } = state;
  const stageRef = useRef<HTMLDivElement | null>(null);
  const panels = useLocationPanels(stageRef);
  /** centerToken 每次递增触发地图居中到当前位置。 */
  const [centerToken, setCenterToken] = useState(0);
  const center = () => setCenterToken((value) => value + 1);
  const search = usePlaceSearch((place) => {
    state.setPlace(place.name, place.lat, place.lng);
    center();
    panels.handleMapFocus();
  });
  const noticeState = useSyncExternalStore(
    officialNoticeStore.subscribe,
    officialNoticeStore.getSnapshot,
    officialNoticeStore.getSnapshot,
  );
  const activeLbsCount = useMemo(() => {
    const today = beijingDay(Date.now());
    return buildDynamicLbsItems(noticeState.notices, today).filter(
      (item) => item.status === 'active' || item.status === 'upcoming',
    ).length;
  }, [noticeState.notices]);
  /** position 为输入框中的有效坐标；无效或为空时地图不显示图钉。 */
  const position = useMemo(() => {
    const latitude = lat.trim() === '' ? Number.NaN : Number(lat);
    const longitude = lng.trim() === '' ? Number.NaN : Number(lng);
    return validCoordinate(latitude, longitude) ? { lat: latitude, lng: longitude } : null;
  }, [lat, lng]);
  /** canOperate 为是否可发起操作；canRestore 为勾选窗口中是否有可还原的记录。 */
  const canOperate = available && !busy && selected.length > 0;
  const canRestore = canOperate && selected.some((pid) => state.applied[pid]);
  const appliedCount = Object.values(state.applied).filter(Boolean).length;

  return (
    <PageFrame
      page={pageDefinitions['virtual-location']}
      className="location-page"
      skeleton="studio"
      headerVariant="studio-bar"
      fullBleed
      meta={
        <>
          <HelpTooltip
            label="查看虚拟定位使用说明"
            title="使用说明"
            placement="bottom"
            maxWidth={340}
            lines={LOCATION_HELP_LINES}
          />
          {appliedCount > 0 && <Badge tone="success">已生效 {appliedCount} 窗</Badge>}
        </>
      }
      actions={
        <div className="location-bar-toggles">
          <Button
            size="sm"
            variant={panels.searchOpen ? 'primary' : 'secondary'}
            leadingIcon={<UiIcon name="search" size="xs" />}
            aria-expanded={panels.searchOpen}
            aria-controls="location-search-panel"
            onClick={panels.toggleSearch}
          >
            搜索 / LBS
            {activeLbsCount > 0 && <span className="location-toggle-count">{activeLbsCount}</span>}
          </Button>
          <Button
            size="sm"
            variant={panels.applyOpen ? 'primary' : 'secondary'}
            leadingIcon={<UiIcon name="pin" size="xs" />}
            aria-expanded={panels.applyOpen}
            aria-controls="location-apply-panel"
            onClick={panels.toggleApply}
          >
            应用到游戏
            {selected.length > 0 && (
              <span className="location-toggle-count">{selected.length}</span>
            )}
          </Button>
        </div>
      }
    >
      <div
        ref={stageRef}
        className="location-stage"
        data-compact={panels.isCompact ? 'true' : 'false'}
      >
        <div className="location-map-wrap">
          <LocationMap
            position={position}
            centerToken={centerToken}
            onPick={(latitude, longitude) => {
              state.setPlace('地图选点', latitude, longitude);
              panels.handleMapFocus();
            }}
          />
        </div>

        {panels.searchOpen && (
          <LocationSearchPanel
            query={search.query}
            searching={search.searching}
            notice={search.notice}
            onQueryChange={search.setQuery}
            onSubmit={() => void search.submit()}
            onSelectPlace={(name, latitude, longitude) => {
              search.setNotice('');
              state.setPlace(name, latitude, longitude);
              center();
              panels.handleMapFocus();
            }}
            onFallbackQuery={(query, notice) => {
              search.setQuery(query);
              search.setNotice(notice);
            }}
            onClose={panels.closeSearch}
          />
        )}

        {panels.applyOpen && (
          <LocationApplyPanel
            available={available}
            busy={busy}
            clients={state.clients}
            selected={selected}
            results={state.results}
            current={state.current}
            error={state.error}
            note={state.note}
            lat={lat}
            lng={lng}
            position={position}
            canOperate={canOperate}
            canRestore={canRestore}
            onSelectClients={state.setSelected}
            onRefreshClients={() => void state.refreshAll()}
            onNoteChange={state.setNote}
            onLatChange={state.setLat}
            onLngChange={state.setLng}
            onSelectHistory={(label, latitude, longitude) => {
              state.setPlace(label, latitude, longitude);
              center();
            }}
            onApply={() => void state.apply()}
            onRestore={() => void state.restore()}
            onClose={panels.closeApply}
          />
        )}

        {position && (
          <div
            className="location-float location-pin-card"
            data-apply-open={panels.applyOpen && !panels.isCompact ? 'true' : 'false'}
          >
            <div>
              <strong>{state.note || '已选位置'}</strong>
              <small>
                {position.lat.toFixed(6)}，{position.lng.toFixed(6)}
              </small>
            </div>
            <Button size="sm" variant="secondary" onClick={center}>
              居中
            </Button>
          </div>
        )}
      </div>
    </PageFrame>
  );
}
