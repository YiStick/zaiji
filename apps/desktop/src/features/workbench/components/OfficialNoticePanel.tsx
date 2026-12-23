/** @file 在版本活动中展示最近有效的官方维护公告及检查状态，复用 @zaiji/ui Badge 与 Button。 */
import { Badge, Button, UiIcon } from '@zaiji/ui';
import { shortDate } from '../model/timeline-model';
import { OFFICIAL_NOTICE_INDEX } from '../model/official-notice';
import { OFFICIAL_NOTICE_CHECK_TIME } from '../services/official-notice-store';
import type { OfficialNoticeState } from '../services/official-notice-store';
import '../styles/official-notice.css';

/** 页面只显示当前数据并发起显式的手动检查。 */
interface OfficialNoticePanelProps {
  /** 不依赖角色的官网公告及请求状态。 */
  readonly state: OfficialNoticeState;
  /** 预览入口标明示例数据；桌面端及注入预览源时可以手动检查。 */
  readonly isPreview: boolean;
  readonly canRefresh: boolean;
  /** 点击后跳过自动检查间隔。 */
  readonly onRefresh: () => void;
}

/** 说明本次检查状态。@param state 当前公告状态。@returns 可读的检查提示。 */
function noticeStatus(state: OfficialNoticeState): string {
  if (state.phase === 'checking') return '正在检查官网公告…';
  if (state.phase === 'failed') return '官网检查失败，稍后会重试。';
  if (state.phase === 'waiting') return '本期公告尚未发布，稍后会补查。';
  return `每周三 ${OFFICIAL_NOTICE_CHECK_TIME} 检查 · 北京时间`;
}

/** 展示官网公告链接。@param props 当前状态及手动操作。@returns 版本活动页的紧凑公告栏。 */
export function OfficialNoticePanel({
  state,
  isPreview,
  canRefresh,
  onRefresh,
}: OfficialNoticePanelProps) {
  /** notice 是最近成功取得的原文，检查失败时仍可打开。 */
  const notice = state.notices[0];
  return (
    <section className="vcal-official-notice" aria-label="阴阳师官方维护公告">
      <div className="vcal-notice-copy">
        <div className="vcal-notice-title">
          <h3>官方维护公告</h3>
          {notice && <Badge tone="neutral">{shortDate(notice.published)} 发布</Badge>}
          {isPreview && <Badge tone="accent">示例公告</Badge>}
        </div>
        <a href={notice?.url ?? OFFICIAL_NOTICE_INDEX} target="_blank" rel="noreferrer">
          {notice?.title ?? '查看官网公告目录'}
        </a>
        <p role="status">{noticeStatus(state)}</p>
      </div>
      {canRefresh && (
        <Button
          size="sm"
          variant="secondary"
          disabled={state.phase === 'checking'}
          loading={state.phase === 'checking'}
          leadingIcon={<UiIcon name="refresh" size="xs" />}
          onClick={onRefresh}
        >
          检查公告
        </Button>
      )}
    </section>
  );
}
