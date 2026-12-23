/** @file 品级徽标 RarityBadge、技能等级标 SkillBadge、御魂强化珠 EnhancePip 与阵容单槽卡 LineupSlotCard。 */
import type { CSSProperties } from "react";
import { Badge } from "@zaiji/ui";
import { getRarityStyle, type GameRarity } from "../catalog/rarity-styles.ts";
import { GameAssetIcon } from "../icons/GameAssetIcon.tsx";
import type { LineupMemberSlot } from "./LineupComponents.tsx";

export type RarityBadgeSize = "sm" | "md" | "lg";

const RARITY_GLYPH_PX: Readonly<Record<RarityBadgeSize, number>> = {
  sm: 13,
  md: 17,
  lg: 22,
};

/** RarityBadge 品级文字纹章属性（色彩着于字形，无实心底色框）。 */
export interface RarityBadgeProps {
  readonly rarity: GameRarity | string;
  readonly size?: RarityBadgeSize;
  readonly heroName?: string;
}

/** 渲染 7 档阴阳师原版品级美术字（UR / SP / SSR / SR / R / N / 素材，支持联动式神名着色）。 */
export function RarityBadge({
  rarity,
  size = "sm",
  heroName,
}: RarityBadgeProps) {
  const rStyle = getRarityStyle(rarity);
  const glyphPx = RARITY_GLYPH_PX[size];
  const cssVars = {
    "--z-rarity-gradient": rStyle.textGradient,
    "--z-rarity-fg-light": rStyle.glyphColor,
    "--z-rarity-fg-dark": rStyle.darkGlyphColor,
    "--z-rarity-filter": rStyle.glyphFilter,
  } as CSSProperties;

  return (
    <span className="z-rarity-emblem" style={cssVars}>
      <span
        className="z-rarity-glyph"
        data-cjk={rStyle.isCjk ? "true" : "false"}
        style={{ fontSize: rStyle.isCjk ? glyphPx - 1 : glyphPx }}
      >
        {rStyle.label}
      </span>
      {heroName && (
        <span
          className="z-rarity-hero-name"
          style={{ fontSize: size === "lg" ? 16 : size === "md" ? 14 : 12 }}
        >
          {heroName}
        </span>
      )}
    </span>
  );
}

/** SkillBadge 式神技能等级徽标属性。 */
export interface SkillBadgeProps {
  readonly levels: readonly [number, number, number];
  readonly maxed?: boolean;
}

/** 渲染式神三技能等级胶囊（满技能自动高亮主色）。 */
export function SkillBadge({ levels, maxed }: SkillBadgeProps) {
  const isMax = maxed ?? levels.every((lv) => lv >= 5);
  return (
    <Badge tone={isMax ? "success" : "neutral"}>
      <span className="z-num">技能 {levels.join("-")}</span>
    </Badge>
  );
}

/** EnhancePip 御魂副属性强化次数珠属性（0～5 次）。 */
export interface EnhancePipProps {
  readonly count: number;
  readonly max?: number;
}

/** 渲染御魂副属性强化命中圆珠（最多 5 珠，直观区分满收益胚子）。 */
export function EnhancePip({ count, max = 5 }: EnhancePipProps) {
  const clamped = Math.max(0, Math.min(max, count));
  return (
    <span
      role="img"
      aria-label={`强化命中 ${clamped} 次`}
      style={{ display: "inline-flex", alignItems: "center", gap: 2 }}
    >
      {Array.from({ length: max }, (_, idx) => {
        const hit = idx < clamped;
        return (
          <span
            key={idx}
            aria-hidden="true"
            style={{
              width: 6,
              height: 6,
              borderRadius: "9999px",
              background: hit
                ? "var(--z-brand-primary)"
                : "var(--z-border-default)",
            }}
          />
        );
      })}
    </span>
  );
}

/** LineupSoulLoadout 阵容配装简表属性。 */
export interface LineupSoulLoadoutProps {
  readonly suitSummary: string;
  readonly speed: number | null;
  readonly statsNote?: string;
}

/** 渲染一图流槽位内的套装、配速与面板指标摘要。 */
export function LineupSoulLoadout({
  suitSummary,
  speed,
  statsNote,
}: LineupSoulLoadoutProps) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
      <div style={{ fontSize: 11, fontWeight: 600, color: "var(--z-text-2)" }}>
        {suitSummary}
      </div>
      <div
        className="z-num"
        style={{
          fontSize: 11,
          fontWeight: 700,
          color: "var(--z-brand-primary)",
        }}
      >
        速度：{speed === null ? "未读取" : speed.toFixed(2)}
      </div>
      {statsNote && (
        <div style={{ fontSize: 11, color: "var(--z-text-2)" }}>
          {statsNote}
        </div>
      )}
    </div>
  );
}

/** LineupSlotCard 单名出战单位卡片属性。 */
export interface LineupSlotCardProps {
  readonly member: LineupMemberSlot;
}

/** 渲染一图流单槽位式神/阴阳师出战卡。 */
export function LineupSlotCard({ member }: LineupSlotCardProps) {
  return (
    <div
      style={{
        padding: 10,
        borderRadius: "var(--z-radius-recessed)",
        background: "var(--z-bg-recessed)",
        border: "1px solid var(--z-border-subtle)",
        display: "flex",
        flexDirection: "column",
        gap: 6,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <GameAssetIcon
          src={member.avatarSrc}
          alt={member.name}
          size="md"
          rounded
        />
        <div style={{ minWidth: 0 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
            {member.rarity && <RarityBadge rarity={member.rarity} />}
            <span
              style={{
                fontWeight: 700,
                fontSize: 12,
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
            >
              {member.name}
            </span>
          </div>
        </div>
      </div>
      <LineupSoulLoadout
        suitSummary={member.suitSummary}
        speed={member.speed}
        statsNote={member.note}
      />
    </div>
  );
}
