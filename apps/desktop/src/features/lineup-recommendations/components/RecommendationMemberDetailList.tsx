/** @file 阵容详情弹框内的成员配装与契灵明细列表，完整呈现御魂、主属性、配速与面板说明。 */
import { LineupAvatar } from '@zaiji/game-assets';
import { AssetImage } from '../../../shared/components/AssetImage';
import type { RecommendationMember } from '../model/recommendation-types';

/** 详情成员配装列表的输入契约。 */
interface RecommendationMemberDetailListProps {
  /** 当前阵容的全部成员（含阴阳师与式神）。 */
  readonly members: readonly RecommendationMember[];
}

/**
 * 判断该阵容是否包含任意已核实的御魂、契灵、配速或完整面板说明。
 * @param members 成员列表。
 * @returns 存在至少一项已核实明细时返回 true。
 */
export function hasVerifiedMemberLoadouts(members: readonly RecommendationMember[]): boolean {
  return members.some(
    (member) =>
      member.soulText !== null ||
      member.mainStats !== null ||
      member.speed !== null ||
      member.hunling !== null ||
      member.loadoutDetail !== null,
  );
}

/**
 * 渲染详情弹框中的成员逐一配装与契灵明细，阴阳师无契灵时不渲染御魂占位。
 * @param props 成员列表。
 * @returns 结构化的成员配装区块。
 */
export function RecommendationMemberDetailList({ members }: RecommendationMemberDetailListProps) {
  return (
    <section className="recommendation-detail-section" aria-label="成员配装与契灵明细">
      <h3>成员配装与契灵</h3>
      <div className="recommendation-detail-members">
        {members.map((member) => {
          /** isOnmyoji 区分阴阳师（契灵）与式神（御魂套装及主属性）。 */
          const isOnmyoji = member.role === 'onmyoji';
          const soulIcons = (member.soulSets ?? []).filter((item) => item.id !== null).slice(0, 2);
          const soulLabel =
            member.soulText ??
            (member.soulSets ? member.soulSets.map((item) => item.name).join('·') : null);

          return (
            <article key={member.id} className="recommendation-detail-member">
              <div className="recommendation-detail-member-head">
                <LineupAvatar
                  src={member.avatar}
                  name={member.name}
                  kind={member.avatarKind}
                  placeholder={member.placeholder}
                  className="recommendation-detail-avatar"
                />
                <div className="recommendation-detail-member-title">
                  <strong>{member.name}</strong>
                  <div className="recommendation-detail-pills">
                    <span className="recommendation-detail-pill is-accent">{member.action}</span>
                    {member.skills && (
                      <span className="recommendation-detail-pill">{member.skills}</span>
                    )}
                    {member.speed && (
                      <span className="recommendation-detail-pill">配速：{member.speed}</span>
                    )}
                  </div>
                </div>
              </div>

              {isOnmyoji ? (
                member.hunling && (
                  <div className="recommendation-detail-loadout">
                    {member.hunling.id && (
                      <AssetImage
                        src={`/assets/hunlings/${member.hunling.id}-game.png`}
                        alt=""
                        width={22}
                        height={22}
                        className="recommendation-soul-icon"
                        loading="lazy"
                      />
                    )}
                    <span>
                      契灵：{member.hunling.name}
                      {member.hunling.detail ? `（${member.hunling.detail}）` : ''}
                    </span>
                  </div>
                )
              ) : (
                <div className="recommendation-detail-loadout">
                  {soulIcons.map((soul) => (
                    <AssetImage
                      key={soul.id}
                      src={`/assets/souls/${soul.id}.png`}
                      alt=""
                      width={22}
                      height={22}
                      className="recommendation-soul-icon"
                      loading="lazy"
                    />
                  ))}
                  <span>
                    {soulLabel ? `御魂：${soulLabel}` : '御魂未注明'}
                    {member.mainStats ? ` · 主属性 ${member.mainStats}` : ''}
                  </span>
                </div>
              )}

              {member.loadoutDetail && (
                <p className="recommendation-detail-note">{member.loadoutDetail}</p>
              )}
            </article>
          );
        })}
      </div>
    </section>
  );
}
