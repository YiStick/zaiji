/** @file 虚拟定位页左上角悬浮搜索与动态 LBS 面板：紧凑单行搜索条、失败提示、动态 LBS 快捷地点与收起按钮。 */
import { Button, IconButton, Input, NoticeBanner } from '@zaiji/ui';
import { LbsEventsBar } from './LbsEventsBar';

/** 左上角搜索与 LBS 面板输入契约。 */
export interface LocationSearchPanelProps {
  /** 搜索输入框当前文案。 */
  readonly query: string;
  /** 是否正在请求地理编码。 */
  readonly searching: boolean;
  /** 搜索或地理编码失败提示。 */
  readonly notice: string;
  /** 更新搜索文案。 */
  readonly onQueryChange: (value: string) => void;
  /** 提交地点搜索或坐标粘贴解析。 */
  readonly onSubmit: () => void;
  /** 选中内置地标、常用城市或解析成功的地点。 */
  readonly onSelectPlace: (name: string, latitude: number, longitude: number) => void;
  /** 新地标自动解析失败时回填搜索框并给出提示。 */
  readonly onFallbackQuery: (query: string, notice: string) => void;
  /** 收起搜索浮层。 */
  readonly onClose: () => void;
}

/**
 * 渲染悬浮于地图左上角的搜索与 LBS 面板，便于宽屏按需折叠与窄屏按钮唤起。
 * @param props 搜索状态、选点回调与关闭回调。
 * @returns 悬浮搜索面板节点。
 */
export function LocationSearchPanel({
  query,
  searching,
  notice,
  onQueryChange,
  onSubmit,
  onSelectPlace,
  onFallbackQuery,
  onClose,
}: LocationSearchPanelProps) {
  return (
    <section
      id="location-search-panel"
      className="location-float location-search-panel"
      aria-label="地点搜索与 LBS 常用定位"
    >
      <div className="location-panel-head">
        <form
          className="location-search"
          onSubmit={(event) => {
            event.preventDefault();
            onSubmit();
          }}
        >
          <label className="location-search-field">
            <span className="location-search-label">搜索地点</span>
            <Input
              controlSize="sm"
              value={query}
              placeholder="城市、地标、地址，或粘贴“纬度, 经度”"
              onChange={(event) => onQueryChange(event.target.value)}
            />
          </label>
          <Button
            type="submit"
            size="sm"
            variant="primary"
            disabled={searching || query.trim() === ''}
          >
            {searching ? '搜索中…' : '搜索'}
          </Button>
        </form>
        <IconButton label="收起搜索面板" size="xs" variant="ghost" icon="close" onClick={onClose} />
      </div>
      {notice && <NoticeBanner tone="danger">{notice}</NoticeBanner>}
      <LbsEventsBar onSelectPlace={onSelectPlace} onFallbackQuery={onFallbackQuery} />
    </section>
  );
}
