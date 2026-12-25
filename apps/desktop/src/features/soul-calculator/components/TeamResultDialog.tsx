/** @file 整队联合配装统一宽弹框：承载分阶段实时求解进度、零冲突核验、成员切换与 6 槽位明细。 */
import { Button } from '@zaiji/ui';
import type { TeamDraftMember } from '../hooks/team-draft';
import type { CachedTeamMemberMeta } from '../model/team-result-cache';
import type { TeamSearchOutcome, TeamSearchProgress } from '../model/team-search';
import { CalculatorDialog } from './CalculatorDialog';
import { TeamResultPanel } from './TeamResultPanel';

/** 整队结果宽弹框入参。 */
interface TeamResultDialogProps {
  /** 阵容标题与成员列表（含缓存成员快照兜底）。 */
  readonly lineupTitle: string;
  readonly members: readonly TeamDraftMember[];
  readonly cachedMembers?: readonly CachedTeamMemberMeta[];
  /** 搜索状态、进度与停止操作。 */
  readonly busy: boolean;
  readonly progress: TeamSearchProgress | null;
  readonly onCancel: () => void;
  /** 求解结果及当前选中的成员编号。 */
  readonly outcome: TeamSearchOutcome | null;
  readonly selectedResultId: string;
  readonly onSelectResultId: (id: string) => void;
  /** 关闭弹框返回修改条件。 */
  readonly onClose: () => void;
}

/** 展示整队联合配装实时进度与零冲突结果的超宽弹框。 */
export function TeamResultDialog({
  lineupTitle,
  members,
  cachedMembers,
  busy,
  progress,
  onCancel,
  outcome,
  selectedResultId,
  onSelectResultId,
  onClose,
}: TeamResultDialogProps) {
  return (
    <CalculatorDialog
      title="整队联合配装结果"
      description={`${lineupTitle} · 共 ${members.length} 名式神联合求解`}
      wide
      onClose={onClose}
      footer={
        <Button size="sm" variant="secondary" onClick={onClose}>
          返回修改条件
        </Button>
      }
    >
      <TeamResultPanel
        lineupTitle={lineupTitle}
        members={members}
        cachedMembers={cachedMembers}
        busy={busy}
        progress={progress}
        onCancel={onCancel}
        outcome={outcome}
        selectedResultId={selectedResultId}
        onSelectResultId={onSelectResultId}
      />
    </CalculatorDialog>
  );
}
