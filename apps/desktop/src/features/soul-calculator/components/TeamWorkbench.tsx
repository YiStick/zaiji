/** @file 整队联合配装工作台：整合顶部配速轴+成员横栏、下方三列精调区与宽弹框防抢占结果。 */
import { memo } from 'react';
import type { useTeamCalculator } from '../hooks/useTeamCalculator';
import { TeamMemberEditor } from './TeamMemberEditor';
import { TeamRelationEditor } from './TeamRelationEditor';
import { TeamResultDialog } from './TeamResultDialog';

/** 整队工作台输入契约。 */
interface TeamWorkbenchProps {
  /** 整队计算控制器。 */
  readonly team: ReturnType<typeof useTeamCalculator>;
}

/** 渲染整队联合配装顶部横栏 + 三列工作台及按需弹出的整队结果宽弹框。 */
export const TeamWorkbench = memo(function TeamWorkbench({ team }: TeamWorkbenchProps) {
  return (
    <>
      {(team.busy || team.outcome) && team.resultOpen && (
        <TeamResultDialog
          lineupTitle={team.cachedLineupTitle}
          members={team.members}
          cachedMembers={team.cachedMembers}
          busy={team.busy}
          progress={team.progress}
          onCancel={team.cancelTeam}
          outcome={team.outcome}
          selectedResultId={team.selectedResultId}
          onSelectResultId={team.setSelectedResultId}
          onClose={() => team.setResultOpen(false)}
        />
      )}

      <TeamMemberEditor
        lineupTitle={team.lineupTitle}
        outcome={team.liveOutcome}
        members={team.members}
        activeMember={team.activeMember}
        onSelect={team.setActiveMemberId}
        onAdd={team.addMember}
        onRemove={team.removeMember}
        onMove={team.moveMember}
        onUpdate={team.updateMember}
        relationSlot={
          <TeamRelationEditor
            members={team.members}
            relations={team.relations}
            excludePresets={team.excludePresets}
            onExcludePresetsChange={team.setExcludePresets}
            onAdd={team.addRelation}
            onUpdate={team.updateRelation}
            onRemove={team.removeRelation}
            onGenerateSpeedChain={team.generateSpeedChain}
          />
        }
      />
    </>
  );
});
