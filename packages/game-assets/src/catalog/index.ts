/** @file @zaiji/game-assets 目录索引模块显式导出。 */

export {
  AWAKENING_MATERIALS,
  EIGHT_SYNC_SCOPES,
  FENGMO_CATALOG,
  REALM_CARD_ITEMS,
  resolveGameAssetUrl,
  type AwakeningMaterialItem,
  type FengmoCatalogData,
  type RealmCardCatalogItem,
  type SyncScopeId,
} from "./domain-metadata.ts";
export {
  GAME_RARITY_STYLES,
  getRarityStyle,
  type GameRarity,
  type GameRarityStyle,
} from "./rarity-styles.ts";
export {
  SHIKIGAMI_THEME_ENTRIES,
  getShikigamiThemeById,
  type ShikigamiThemeEntry,
} from "./shikigami-recipes.ts";
export {
  SOUL_SUITS_CATALOG,
  getSoulSuitMeta,
  isSixPieceEligibleSuit,
  type SoulSuitKind,
  type SoulSuitMeta,
} from "./soul-suits-catalog.ts";
export {
  SOUL_MAIN_SLOT_OPTIONS,
  type SoulMainAttrOption,
} from "./soul-main-attrs.ts";
export {
  EMPTY_SOUL_PANEL_BONUS,
  SOUL_ALL_CONSTRAINT_METRICS,
  SOUL_BOUND_SHORTCUTS,
  SOUL_EXTRA_BONUS_FIELDS,
  isPercentSoulMetric,
  type SoulBoundMetricOption,
  type SoulBoundRule,
  type SoulBoundShortcut,
  type SoulDamageBonusMode,
  type SoulExtraBonusField,
  type SoulMetricKey,
  type SoulPanelBonus,
} from "./soul-metrics.ts";
