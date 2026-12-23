/** @file 整队联合配装工作台：整合顶部配速顺序轴、左侧成员与关系编辑、右侧防抢占结果。 */
import { memo } from 'react';
import type { useTeamCalculator } from '../hooks/useTeamCalculator';
import { TeamMemberEditor } from './TeamMemberEditor';
import { TeamRelationEditor } from './TeamRelationEditor';
import { TeamResultPanel } from './TeamResultPanel';
import { TeamSpeedAxis } from './TeamSpeedAxis';

/** 整队工作台输入契约。 */
interface TeamWorkbenchProps {
  /** 整队计算控制器。 */
  readonly team: ReturnType<typeof useTeamCalculator>;
}

/** 渲染整队联合配装双栏工作台。 */
export const TeamWorkbench = memo(function TeamWorkbench({ team }: TeamWorkbenchProps) {
  return (
    <>
      <TeamSpeedAxis
        members={team.members}
        activeMemberId={team.activeMemberId}
        onSelectMember={team.setActiveMemberId}
        outcome={team.outcome}
      />
      <div className="sc-workbench">
        <div className="sc-config-column">
          <TeamMemberEditor
            members={team.members}
            activeMember={team.activeMember}
            onSelect={team.setActiveMemberId}
            onAdd={team.addMember}
            onRemove={team.removeMember}
            onMove={team.moveMember}
            onUpdate={team.updateMember}
          />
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
        </div>
        <TeamResultPanel
          lineupTitle={team.lineupTitle}
          members={team.members}
          busy={team.busy}
          progress={team.progress}
          onCancel={team.cancelTeam}
          outcome={team.outcome}
          selectedResultId={team.selectedResultId}
          onSelectResultId={team.setSelectedResultId}
        />
      </div>
    </>
  );
});
