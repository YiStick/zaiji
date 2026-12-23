/** @file 渲染推荐成员卡的御魂套装（式神位）或契灵配置（阴阳师位）；套装按词组分行防断字，无契灵时留空。 */
import { AssetImage } from '../../../shared/components/AssetImage';
import type { RecommendationMember } from '../model/recommendation-types';

/** 成员配装展示组件仅消费单个已解析成员。 */
interface RecommendationMemberLoadoutProps {
  /** 已合并离线核实配装与契灵的成员对象。 */
  readonly member: RecommendationMember;
}

/**
 * 将带中点的复合套装文案拆为独立词组行，防止中文御魂名称被单字折行。
 * @param label 紧凑御魂组合文案（如「片叶之苇·荒骷髅」）。
 * @returns 最多两行的词组数组。
 */
function splitSoulLines(label: string): readonly string[] {
  const parts = label
    .split(/[·・]/)
    .map((part) => part.trim())
    .filter(Boolean);
  return parts.length > 0 ? parts.slice(0, 2) : [label];
}

/**
 * 渲染阴阳师契灵或式神御魂套装与二四六主属性。
 * @param props 成员配置对象。
 * @returns 等高对齐的契灵/御魂区块；阴阳师无契灵时返回透明占位以保住六行 subgrid 对齐。
 */
export function RecommendationMemberLoadout({ member }: RecommendationMemberLoadoutProps) {
  if (member.role === 'onmyoji') {
    const hunling = member.hunling;
    if (!hunling) {
      return <div className="recommendation-loadout-empty" aria-hidden="true" />;
    }
    const fullTip = hunling.detail
      ? `契灵·${hunling.name}：${hunling.detail}`
      : `契灵·${hunling.name}`;
    return (
      <div className="recommendation-loadout is-hunling" title={fullTip}>
        {hunling.id && (
          <div className="recommendation-soul-icons">
            <AssetImage
              src={`/assets/hunlings/${hunling.id}-game.png`}
              alt=""
              width={20}
              height={20}
              className="recommendation-soul-icon"
              loading="lazy"
            />
          </div>
        )}
        <strong className="recommendation-soul-line">契灵·{hunling.name}</strong>
        {hunling.detail && <span className="recommendation-hunling-detail">{hunling.detail}</span>}
      </div>
    );
  }

  /** soulIcons 仅取存在官方图标编号的前两个套装，保持紧凑六列清晰可辨。 */
  const soulIcons = (member.soulSets ?? []).filter((item) => item.id !== null).slice(0, 2);
  const soulLabel =
    member.soulText ??
    (member.soulSets ? member.soulSets.map((item) => item.name).join('·') : null);

  if (!soulLabel && !member.mainStats) {
    return <div className="recommendation-loadout is-empty">御魂未注明</div>;
  }

  const soulLines = soulLabel ? splitSoulLines(soulLabel) : [];
  const fullTip = [soulLabel, member.mainStats].filter(Boolean).join(' · ');

  return (
    <div className="recommendation-loadout is-configured" title={fullTip}>
      {soulIcons.length > 0 && (
        <div className="recommendation-soul-icons">
          {soulIcons.map((soul) => (
            <AssetImage
              key={soul.id}
              src={`/assets/souls/${soul.id}.png`}
              alt=""
              width={20}
              height={20}
              className="recommendation-soul-icon"
              loading="lazy"
            />
          ))}
        </div>
      )}
      {soulLines.length > 0 && (
        <div className="recommendation-soul-names" aria-label={soulLabel ?? undefined}>
          {soulLines.map((line, index) => (
            <strong key={`${line}-${index}`} className="recommendation-soul-line">
              {line}
            </strong>
          ))}
        </div>
      )}
      {member.mainStats && (
        <span className="recommendation-soul-main" title={member.mainStats}>
          {member.mainStats}
        </span>
      )}
    </div>
  );
}
