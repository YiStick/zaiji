/** @file 委托 @zaiji/game-assets ResourceCounter 与 FosterRecordList 展示未领取寄养资源及纸人手札寄养记录。 */
import { FosterRecordList, ResourceCounter } from '@zaiji/game-assets';
import {
  Badge,
  NoticeBanner,
  ResponsiveGrid,
  SectionHeader,
  type HonestDataState,
} from '@zaiji/ui';
import type { FosterIncome, FosterRecords } from '../model/types';
import { captureLabel } from '../model/workbench-clock';

/** 寄养资源面板的展示输入。 */
interface WorkbenchFosterProps {
  /** 当前角色的完整累计；null 表示尚未读取，不能以零值替代。 */
  readonly income: FosterIncome | null;
  /** 分类失败与读取时间，只有独立网页预览才显示示例标记。 */
  readonly error?: string;
  /** 当前角色的纸人手札寄养记录；null 表示未读取或旧快照缺失。 */
  readonly records?: FosterRecords | null;
  readonly recordsError?: string;
  /** 参考当前时间（毫秒），用于格式化相对时间。 */
  readonly nowMs?: number;
  readonly capturedAt?: string | null;
  readonly isPreview?: boolean;
}

/** 展示两类未领取资源与我的/好友寄养记录。@param props 当前角色累计、寄养记录及读取状态。@returns 带来源时间的只读面板。 */
export function WorkbenchFoster({
  income,
  error = '',
  records = null,
  recordsError = '',
  nowMs,
  capturedAt,
  isPreview = false,
}: WorkbenchFosterProps) {
  const resources = [
    { name: '勾玉', iconSrc: '/assets/resources/jade.png', amount: income?.jade },
    { name: '体力', iconSrc: '/assets/resources/energy.png', amount: income?.energy },
  ];
  const resolveState = (amount: number | undefined): HonestDataState => {
    if (amount !== undefined) return 'ready';
    return error ? 'failed' : 'unread';
  };
  const recordsState: HonestDataState =
    records !== null ? 'ready' : recordsError ? 'failed' : 'unread';

  return (
    <section className="wb-panel wb-foster" aria-labelledby="wb-foster-title">
      <SectionHeader
        id="wb-foster-title"
        title="寄养累计"
        description="结界寄养已结算、尚未领取的勾玉与体力。"
        actions={
          <Badge tone={isPreview ? 'accent' : 'neutral'}>
            {isPreview ? '示例数据' : captureLabel(capturedAt)}
          </Badge>
        }
      />
      <ResponsiveGrid preset="two-col" className="wb-foster-grid">
        {resources.map((resource) => (
          <ResourceCounter
            key={resource.name}
            label={resource.name}
            iconSrc={resource.iconSrc}
            state={resolveState(resource.amount)}
            value={resource.amount}
          />
        ))}
      </ResponsiveGrid>
      {income === null && (
        <div style={{ marginTop: 12 }}>
          <NoticeBanner tone={error ? 'danger' : 'info'}>
            {error || '当前快照尚未包含寄养收益，请前往数据档案更新。'}
          </NoticeBanner>
        </div>
      )}
      <FosterRecordList
        myRecords={records?.myRecords ?? []}
        friendRecords={records?.friendRecords ?? []}
        state={recordsState}
        message={recordsError}
        nowMs={nowMs}
      />
    </section>
  );
}
