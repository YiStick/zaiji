/** @file 工具箱中的虚拟定位页：地图铺满，搜索、动态 LBS 与应用面板浮在地图上，选点后应用到勾选窗口。 */
import { useMemo, useState } from 'react';
import { Button, Input, NoticeBanner, SectionHeader } from '@zaiji/ui';
import { PageFrame } from '../../shared/components/PageFrame';
import { pageDefinitions } from '../../shared/page-definitions';
import { ClientPicker } from './ClientPicker';
import { LbsEventsBar } from './LbsEventsBar';
import { LocationHistoryBar } from './LocationHistoryBar';
import { LocationMap } from './LocationMap';
import { validCoordinate } from './location-search';
import { usePlaceSearch } from './usePlaceSearch';
import { useVirtualLocation } from './useVirtualLocation';
import './virtual-location.css';
import './virtual-location-controls.css';
import './location-20.css';

/** 提供地图选点、动态 LBS 快捷定位、窗口多选、启用与还原。@returns 虚拟定位界面。 */
export function VirtualLocationPage() {
  const state = useVirtualLocation();
  const { lat, lng, selected, busy, available } = state;
  /** centerToken 每次递增触发地图居中到当前位置。 */
  const [centerToken, setCenterToken] = useState(0);
  const center = () => setCenterToken((value) => value + 1);
  const search = usePlaceSearch((place) => {
    state.setPlace(place.name, place.lat, place.lng);
    center();
  });
  /** position 为输入框中的有效坐标；无效或为空时地图不显示图钉。 */
  const position = useMemo(() => {
    const latitude = lat.trim() === '' ? Number.NaN : Number(lat);
    const longitude = lng.trim() === '' ? Number.NaN : Number(lng);
    return validCoordinate(latitude, longitude) ? { lat: latitude, lng: longitude } : null;
  }, [lat, lng]);
  /** canOperate 为是否可发起操作；canRestore 为勾选窗口中是否有可还原的记录。 */
  const canOperate = available && !busy && selected.length > 0;
  const canRestore = canOperate && selected.some((pid) => state.applied[pid]);

  return (
    <PageFrame
      page={pageDefinitions['virtual-location']}
      className="location-page"
      skeleton="studio"
      headerVariant="compact"
    >
      <div className="location-stage">
        <div className="location-map-wrap">
          <LocationMap
            position={position}
            centerToken={centerToken}
            onPick={(latitude, longitude) => state.setPlace('地图选点', latitude, longitude)}
          />
          <div className="location-float location-search-float">
            <form
              className="location-search"
              onSubmit={(event) => {
                event.preventDefault();
                void search.submit();
              }}
            >
              <label>
                搜索地点
                <Input
                  controlSize="sm"
                  value={search.query}
                  placeholder="城市、地标、地址，或粘贴“纬度, 经度”"
                  onChange={(event) => search.setQuery(event.target.value)}
                />
              </label>
              <Button
                type="submit"
                size="sm"
                variant="primary"
                disabled={search.searching || search.query.trim() === ''}
              >
                {search.searching ? '搜索中…' : '搜索'}
              </Button>
            </form>
            {search.notice && <NoticeBanner tone="danger">{search.notice}</NoticeBanner>}
            <LbsEventsBar
              onSelectPlace={(name, latitude, longitude) => {
                search.setNotice('');
                state.setPlace(name, latitude, longitude);
                center();
              }}
              onFallbackQuery={(query, notice) => {
                search.setQuery(query);
                search.setNotice(notice);
              }}
            />
          </div>
          {position && (
            <div className="location-float location-pin-card">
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
        <aside className="location-float location-apply" aria-label="应用到游戏">
          <SectionHeader size="card" title="应用到游戏" />
          {!available && <NoticeBanner tone="danger">虚拟定位仅在桌面客户端可用。</NoticeBanner>}
          <ClientPicker
            clients={state.clients}
            selected={selected}
            results={state.results}
            current={state.current}
            disabled={!available || busy}
            onSelect={state.setSelected}
            onRefresh={() => void state.refreshAll()}
          />
          {state.error && <NoticeBanner tone="danger">{state.error}</NoticeBanner>}
          <div className="location-fields">
            <label>
              地点备注
              <Input
                controlSize="sm"
                value={state.note}
                onChange={(event) => state.setNote(event.target.value)}
              />
            </label>
            <label>
              纬度
              <Input
                controlSize="sm"
                inputMode="decimal"
                value={lat}
                onChange={(event) => state.setLat(event.target.value)}
              />
            </label>
            <label>
              经度
              <Input
                controlSize="sm"
                inputMode="decimal"
                value={lng}
                onChange={(event) => state.setLng(event.target.value)}
              />
            </label>
          </div>
          <LocationHistoryBar
            currentNote={state.note}
            currentPosition={position}
            onSelectHistory={(label, latitude, longitude) => {
              state.setPlace(label, latitude, longitude);
              center();
            }}
          />
          <p className="location-hint">WGS84 坐标；高德、百度需先转换。</p>
          <div className="location-actions">
            <Button
              size="sm"
              variant="primary"
              onClick={() => void state.apply()}
              disabled={!canOperate}
            >
              启用虚拟定位
            </Button>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => void state.restore()}
              disabled={!canRestore}
            >
              恢复原位置
            </Button>
          </div>
        </aside>
      </div>
    </PageFrame>
  );
}
