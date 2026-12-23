/** @file 斗技段位徽章 DuelRankBadge、契灵卡 HunlingCard、外观卡 AppearanceCard 与荣誉徽章卡 HonorBadgeCard。 */
import { Badge, Card } from "@zaiji/ui";
import { GameAssetIcon } from "../icons/GameAssetIcon.tsx";

/** DuelRankBadge 斗技段位徽章属性。 */
export interface DuelRankBadgeProps {
  readonly tierName: string;
  readonly score?: number | null;
  readonly stars?: number | null;
  readonly iconSrc?: string | null;
}

/** 渲染斗技段位、积分或名士星数徽章。 */
export function DuelRankBadge({
  tierName,
  score,
  stars,
  iconSrc,
}: DuelRankBadgeProps) {
  return (
    <div
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 8,
        padding: "4px 10px",
        borderRadius: "var(--z-radius-pill)",
        background: "var(--z-bg-recessed)",
        border: "1px solid var(--z-border-default)",
      }}
    >
      <GameAssetIcon src={iconSrc} alt={tierName} size="sm" rounded />
      <span style={{ fontWeight: 600, fontSize: "var(--z-type-control)" }}>
        {tierName}
      </span>
      {stars != null && (
        <span
          className="z-num"
          style={{ fontSize: 12, color: "var(--z-brand-primary)" }}
        >
          ★{stars}
        </span>
      )}
      {score != null && (
        <span
          className="z-num"
          style={{ fontSize: 12, color: "var(--z-text-2)" }}
        >
          {score}分
        </span>
      )}
    </div>
  );
}

/** HunlingCard 契灵养成卡片属性。 */
export interface HunlingCardProps {
  readonly name: string;
  readonly star: number;
  readonly traits: readonly string[];
  readonly boundOnmyoji?: string;
  readonly iconSrc?: string | null;
}

/** 渲染契灵星级、术印词条与镇墓兽/火灵等绑定信息。 */
export function HunlingCard({
  name,
  star,
  traits,
  boundOnmyoji,
  iconSrc,
}: HunlingCardProps) {
  return (
    <Card style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <GameAssetIcon src={iconSrc} alt={name} size="md" rounded />
          <span style={{ fontWeight: 700 }}>
            {star}★ {name}
          </span>
        </div>
        {boundOnmyoji && <Badge tone="info">{boundOnmyoji}</Badge>}
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
        {traits.map((t, i) => (
          <Badge key={i} tone="neutral">
            {t}
          </Badge>
        ))}
      </div>
    </Card>
  );
}

/** AppearanceCard 皮肤/头像框/庭院主题卡片属性。 */
export interface AppearanceCardProps {
  readonly id: string;
  readonly title: string;
  readonly categoryLabel: string;
  readonly owned: boolean;
  readonly imageSrc?: string | null;
}

/** 渲染头像框、式神皮肤与庭院幕间收藏卡片。 */
export function AppearanceCard({
  title,
  categoryLabel,
  owned,
  imageSrc,
}: AppearanceCardProps) {
  return (
    <Card
      data-owned={owned ? "true" : "false"}
      style={{
        background: owned ? undefined : "var(--z-bg-recessed)",
        borderStyle: owned ? undefined : "dashed",
        display: "flex",
        alignItems: "center",
        gap: 10,
      }}
    >
      <GameAssetIcon src={imageSrc} alt={title} size="xl" />
      <div style={{ minWidth: 0, flex: 1 }}>
        <div style={{ fontWeight: 600 }}>{title}</div>
        <div style={{ fontSize: 11, color: "var(--z-text-2)", marginTop: 2 }}>
          {categoryLabel} · {owned ? "已收录" : "未收录"}
        </div>
      </div>
    </Card>
  );
}

/** HonorBadgeCard 印记与荣誉成就卡片属性。 */
export interface HonorBadgeCardProps {
  readonly name: string;
  readonly tierLabel: string;
  readonly description: string;
  readonly unlocked: boolean;
  readonly iconSrc?: string | null;
}

/** 渲染账号名士/秘闻/绘卷荣誉印记卡片。 */
export function HonorBadgeCard({
  name,
  tierLabel,
  description,
  unlocked,
  iconSrc,
}: HonorBadgeCardProps) {
  return (
    <Card style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <GameAssetIcon src={iconSrc} alt={name} size="md" />
          <span style={{ fontWeight: 600 }}>{name}</span>
        </div>
        <Badge tone={unlocked ? "success" : "neutral"}>{tierLabel}</Badge>
      </div>
      <div style={{ fontSize: "var(--z-type-meta)", color: "var(--z-text-2)" }}>
        {description}
      </div>
    </Card>
  );
}
