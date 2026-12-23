/** @file 式神卡 ShikigamiCard、诚实四态资源计数器 ResourceCounter 与结界卡磁贴组件。 */
import { Card, type HonestDataState } from "@zaiji/ui";
import type { GameRarity } from "../catalog/rarity-styles.ts";
import { GameAssetIcon } from "../icons/GameAssetIcon.tsx";
import { RarityBadge } from "./DomainMicroBadges.tsx";
import { resolveRealmCardIcon } from "./realm-card-slot-helpers.ts";

export {
  RealmCardRecipeSlots,
  resolveRealmCardIcon,
  type RealmCardOutputPreview,
  type RealmCardRecipeSlotsProps,
  type RealmCardSlotInput,
} from "./RealmCardRecipeSlots.tsx";

/** ShikigamiCard 式神卡片属性。 */
export interface ShikigamiCardProps {
  readonly heroId: string;
  readonly name: string;
  readonly rarity: GameRarity;
  readonly star: number;
  readonly level: number;
  readonly skillLevels?: readonly [number, number, number];
  readonly avatarSrc?: string | null;
  readonly onClick?: () => void;
}

/** 渲染带原版 7 品级字形色与技能等级标识的式神图鉴卡。 */
export function ShikigamiCard({
  name,
  rarity,
  star,
  level,
  skillLevels,
  avatarSrc,
  onClick,
}: ShikigamiCardProps) {
  return (
    <Card interactive={Boolean(onClick)} onClick={onClick}>
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <GameAssetIcon src={avatarSrc} alt={name} size="xl" rounded />
        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{ display: "flex", alignItems: "baseline", gap: 6 }}>
            <RarityBadge rarity={rarity} size="md" heroName={name} />
          </div>
          <div
            className="z-num"
            style={{ fontSize: 12, color: "var(--z-text-2)", marginTop: 4 }}
          >
            {star}★ · Lv.{level}
            {skillLevels ? ` · 技能 ${skillLevels.join("-")}` : ""}
          </div>
        </div>
      </div>
    </Card>
  );
}

/** ResourceCounter 资源票券计数器属性（严守真实 0 与未读取四态区分）。 */
export interface ResourceCounterProps {
  readonly label: string;
  readonly state?: HonestDataState;
  readonly value?: number;
  readonly unit?: string;
  readonly iconSrc?: string | null;
}

const RESOURCE_FALLBACK: Readonly<
  Record<Exclude<HonestDataState, "ready">, string>
> = {
  unread: "未读取",
  unknown: "未知",
  failed: "读取失败",
};

/** 渲染勾玉、蓝票、体力等货币票券的四态诚实数值卡。 */
export function ResourceCounter({
  label,
  state = "ready",
  value = 0,
  unit,
  iconSrc,
}: ResourceCounterProps) {
  return (
    <Card style={{ display: "flex", alignItems: "center", gap: 10 }}>
      <GameAssetIcon src={iconSrc} alt={label} size="lg" />
      <div>
        <div
          style={{ fontSize: "var(--z-type-meta)", color: "var(--z-text-2)" }}
        >
          {label}
        </div>
        <div
          className="z-num"
          style={{ fontSize: "var(--z-type-section)", fontWeight: 700 }}
        >
          {state === "ready"
            ? `${value.toLocaleString("en-US")}${unit ?? ""}`
            : RESOURCE_FALLBACK[state]}
        </div>
      </div>
    </Card>
  );
}

/** RealmCardTile 结界卡磁贴属性。 */
export interface RealmCardTileProps {
  readonly id: string;
  readonly name: string;
  readonly star: 1 | 2 | 3 | 4 | 5 | 6;
  readonly hours: number;
  readonly hourlyYieldText: string;
  readonly iconSrc?: string | null;
  readonly selected?: boolean;
  readonly onSelect?: (id: string) => void;
}

/** 渲染 1~6★ 结界卡星级、时长与每小时产出磁贴。 */
export function RealmCardTile({
  id,
  name,
  star,
  hours,
  hourlyYieldText,
  iconSrc,
  selected = false,
  onSelect,
}: RealmCardTileProps) {
  return (
    <Card
      interactive={Boolean(onSelect)}
      data-selected={selected || undefined}
      onClick={onSelect ? () => onSelect(id) : undefined}
      style={selected ? { borderColor: "var(--z-brand-primary)" } : undefined}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <GameAssetIcon
          src={resolveRealmCardIcon(name, iconSrc, star)}
          alt={name}
          size="lg"
        />
        <div>
          <div style={{ fontWeight: 600 }}>
            {star}★ {name}
          </div>
          <div
            className="z-num"
            style={{ fontSize: 11, color: "var(--z-text-2)" }}
          >
            {hours}h · {hourlyYieldText}
          </div>
        </div>
      </div>
    </Card>
  );
}
