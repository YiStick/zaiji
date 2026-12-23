/** @file 结界卡 3+1 合成槽类型契约、原版图标映射与产出槽推演辅助函数。 */

const REALM_CARD_ICON_MAP: Readonly<Record<string, string>> = {
  太阴: "/assets/realm-cards/200001.png",
  太阴符咒: "/assets/realm-cards/200001.png",
  伞室内: "/assets/realm-cards/200011.png",
  斗鱼: "/assets/realm-cards/200021.png",
  太鼓: "/assets/realm-cards/200031.png",
  鬼火烧: "/assets/realm-cards/200401.png",
  葫芦酒: "/assets/realm-cards/200411.png",
  口水蛙: "/assets/realm-cards/200421.png",
  孟婆汤: "/assets/realm-cards/200431.png",
  绵绵冰: "/assets/realm-cards/200441.png",
  千年笛: "/assets/realm-cards/200451.png",
  神乐铃: "/assets/realm-cards/200461.png",
  天雷鼓: "/assets/realm-cards/200471.png",
  阎琵琶: "/assets/realm-cards/200481.png",
  炼妖琴: "/assets/realm-cards/200491.png",
  胧车: "/assets/realm-cards/200501.png",
  食趣: "/assets/realm-cards/200511.png",
  蜜意珍馐: "/assets/realm-cards/200526.png",
};

/** 四类常规结界卡按星级分档的原版图标（[1–3★, 4–5★, 6★]）。 */
const REALM_CARD_TIER_ICON_MAP: Readonly<
  Record<string, readonly [string, string, string]>
> = {
  太阴: [
    "/assets/realm-cards/200001.png",
    "/assets/realm-cards/200004.png",
    "/assets/realm-cards/200006.png",
  ],
  太阴符咒: [
    "/assets/realm-cards/200001.png",
    "/assets/realm-cards/200004.png",
    "/assets/realm-cards/200006.png",
  ],
  伞室内: [
    "/assets/realm-cards/200011.png",
    "/assets/realm-cards/200014.png",
    "/assets/realm-cards/200016.png",
  ],
  斗鱼: [
    "/assets/realm-cards/200021.png",
    "/assets/realm-cards/200024.png",
    "/assets/realm-cards/200026.png",
  ],
  太鼓: [
    "/assets/realm-cards/200031.png",
    "/assets/realm-cards/200034.png",
    "/assets/realm-cards/200036.png",
  ],
};

/** 根据结界卡名称与星级解析客户端对应档位的原版图标路径（1–3★ / 4–5★ / 6★）。 */
export function resolveRealmCardIcon(
  name: string,
  explicitSrc?: string | null,
  star?: number | null,
): string | null {
  if (explicitSrc !== undefined) return explicitSrc;
  const tiers = REALM_CARD_TIER_ICON_MAP[name];
  if (tiers && star != null && Number.isFinite(star)) {
    if (star >= 6) return tiers[2];
    if (star >= 4) return tiers[1];
    return tiers[0];
  }
  return REALM_CARD_ICON_MAP[name] ?? null;
}

/** 单个合成素材槽输入项。 */
export interface RealmCardSlotInput {
  readonly name: string;
  readonly star: number;
  readonly iconSrc?: string | null;
  readonly yieldText?: string;
}

/** 第 4 槽（+1 合成目标产出槽）显式展示覆盖项。 */
export interface RealmCardOutputPreview {
  readonly name: string;
  readonly starText: string;
  readonly iconSrc?: string | null;
  readonly badgeText?: string;
}

/** RealmCardRecipeSlots 结界卡 3+1 合成槽组件属性。 */
export interface RealmCardRecipeSlotsProps {
  readonly slots: readonly (RealmCardSlotInput | null)[];
  readonly expectedOutputText: string;
  readonly outputSlot?: RealmCardOutputPreview;
  readonly onSlotClick?: (slotIndex: 0 | 1 | 2) => void;
  readonly onClear?: () => void;
}

/** 根据当前已放入的素材槽自动推演 +1 产出目标槽预览信息。 */
export function resolveRecipeOutputPreview(
  filledCount: number,
  maxStar: number,
  expectedOutputText: string,
  explicit?: RealmCardOutputPreview,
): RealmCardOutputPreview {
  if (explicit) return explicit;
  const ready = filledCount === 3;
  const isDouyuOnly =
    expectedOutputText.includes("斗鱼") && !expectedOutputText.includes("太鼓");
  return {
    name: isDouyuOnly ? "斗鱼" : "太鼓",
    starText: ready ? `${Math.max(4, maxStar)}★~6★` : "待凑齐 3 枚",
    badgeText: ready ? "3➔1 产出槽" : `差 ${3 - filledCount} 枚`,
  };
}
