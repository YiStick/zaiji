/** @file 复用公共成员网格呈现一图流，突出有效技能与配速，弱化缺省占位，阴阳师无契灵留空。 */
import { LineupMemberCard, LineupMemberGrid } from '@zaiji/game-assets';
import type { RecommendationMember } from '../model/recommendation-types';
import { RecommendationMemberLoadout } from './RecommendationMemberLoadout';

/** 一图流已经解析的成员。 */
interface RecommendationMembersProps {
  /** 不截断超过五位的原稿成员，交由说明提示替换关系。 */
  readonly members: readonly RecommendationMember[];
}

/** 展示成员。@param props 成员身份列表。@returns 六列自适应一图流或明确空状态。 */
export function RecommendationMembers({ members }: RecommendationMembersProps) {
  if (members.length === 0)
    return <p className="recommendation-help">成员构成未注明，可复制阵容码后在游戏中核对。</p>;
  return (
    <LineupMemberGrid label="阵容成员与配置" columns={6} density="compact">
      {members.map((member) => {
        /** 阴阳师位缺省技能/配速以透明节点维持六行对齐；式神位区分有效值与弱化缺省。 */
        const isOnmyoji = member.role === 'onmyoji';
        const skillsNode = member.skills ? (
          <span className="recommendation-meta-value" title={member.skills}>
            {member.skills}
          </span>
        ) : isOnmyoji ? (
          <span className="recommendation-slot-empty" aria-hidden="true" />
        ) : (
          <span className="recommendation-meta-muted">技能未注明</span>
        );

        const speedNode = member.speed ? (
          <span className="recommendation-speed-badge" title={member.speed}>
            {member.speed}
          </span>
        ) : isOnmyoji ? (
          <span className="recommendation-slot-empty" aria-hidden="true" />
        ) : (
          <span className="recommendation-meta-muted">配速未注明</span>
        );

        return (
          <LineupMemberCard
            key={member.id}
            name={member.name}
            avatar={member.avatar}
            avatarKind={member.avatarKind}
            placeholder={member.placeholder}
            density="compact"
            level={4}
            action={member.action}
            skills={skillsNode}
            loadout={<RecommendationMemberLoadout member={member} />}
            speed={speedNode}
          />
        );
      })}
    </LineupMemberGrid>
  );
}
