/** @file @zaiji/game-assets 阴阳师资源索引、23 页和风图标与领域业务组件公开出口。 */
import { LOGGER_PACKAGE_ID } from "@zaiji/logger";
import { UI_PACKAGE_ID } from "@zaiji/ui";

/** 游戏资产与业务组件子包稳定标识。 */
export const GAME_ASSETS_PACKAGE_ID = "@zaiji/game-assets" as const;
/** 上游运行时子包标识元组，用于核对单向依赖链路。 */
export const GAME_ASSETS_UPSTREAMS = [
  LOGGER_PACKAGE_ID,
  UI_PACKAGE_ID,
] as const;

/** 阴阳师目录元数据、御魂指标目录与静态路径解析。 */
export { AWAKENING_MATERIALS, EIGHT_SYNC_SCOPES } from "./catalog/index.ts";
export { EMPTY_SOUL_PANEL_BONUS, FENGMO_CATALOG } from "./catalog/index.ts";
export { GAME_RARITY_STYLES, REALM_CARD_ITEMS } from "./catalog/index.ts";
export { SHIKIGAMI_THEME_ENTRIES } from "./catalog/index.ts";
export { SOUL_ALL_CONSTRAINT_METRICS } from "./catalog/index.ts";
export { SOUL_BOUND_SHORTCUTS } from "./catalog/index.ts";
export { SOUL_EXTRA_BONUS_FIELDS } from "./catalog/index.ts";
export { SOUL_SUITS_CATALOG, getRarityStyle } from "./catalog/index.ts";
export { getShikigamiThemeById, getSoulSuitMeta } from "./catalog/index.ts";
export { isPercentSoulMetric } from "./catalog/index.ts";
export { isSixPieceEligibleSuit } from "./catalog/index.ts";
export { resolveGameAssetUrl } from "./catalog/index.ts";
export type { AwakeningMaterialItem } from "./catalog/index.ts";
export type { FengmoCatalogData, GameRarity } from "./catalog/index.ts";
export type { GameRarityStyle } from "./catalog/index.ts";
export type { RealmCardCatalogItem } from "./catalog/index.ts";
export type { ShikigamiThemeEntry } from "./catalog/index.ts";
export type { SoulBoundMetricOption } from "./catalog/index.ts";
export type { SoulBoundRule, SoulBoundShortcut } from "./catalog/index.ts";
export type { SoulDamageBonusMode } from "./catalog/index.ts";
export type { SoulExtraBonusField } from "./catalog/index.ts";
export type { SoulMetricKey, SoulPanelBonus } from "./catalog/index.ts";
export type { SoulSuitKind, SoulSuitMeta } from "./catalog/index.ts";
export type { SyncScopeId } from "./catalog/index.ts";

/** 23 页和风导航图标与游戏位图容器。 */
export { GAME_NAV_ICONS, GAME_NAV_ICON_NAMES } from "./icons/index.ts";
export { GameAssetIcon, GameNavIcon } from "./icons/index.ts";
export type { GameAssetIconProps, GameNavIconDef } from "./icons/index.ts";
export type { GameNavIconName, GameNavIconProps } from "./icons/index.ts";
export type { NavSvgLayer } from "./icons/index.ts";

/** 阴阳师领域业务组件与图片解耦上下文。 */
export { AccountRoleAvatar, AccountRoleCapsule } from "./components/index.ts";
export { AppearanceCard, CreatorPlatformCard } from "./components/index.ts";
export { DamageBonusFields, DuelRankBadge } from "./components/index.ts";
export { DynamicStatBoundsEditor } from "./components/index.ts";
export { EnhancePip, ExtraBonusPanel } from "./components/index.ts";
export { FengmoAnswerCard, FengmoMiniWindow } from "./components/index.ts";
export { FosterRecordList } from "./components/index.ts";
export { formatFosterRelativeTime } from "./components/index.ts";
export { GameAssetImageProvider } from "./components/index.ts";
export { GameAssetImg, HonorBadgeCard } from "./components/index.ts";
export { HunlingCard, LineupAvatar } from "./components/index.ts";
export { LineupMemberCard, LineupMemberGrid } from "./components/index.ts";
export { LineupMemberSummary } from "./components/index.ts";
export { LineupOneImageBoard } from "./components/index.ts";
export { LineupSlotCard, LineupSoulLoadout } from "./components/index.ts";
export {
  DEFAULT_MONITOR_HEIGHT,
  DEFAULT_MONITOR_WIDTH,
  MonitorLayoutCanvas,
  MonitorTilePicker,
  promoteActiveTile,
  resolveMonitorGeometry,
  resolveTileBoxes,
  sharedHorizontalBorder,
  sharedVerticalBorder,
} from "./components/index.ts";
export { MultiAccountCompareDialog } from "./components/index.ts";
export { PetFanContextMenu } from "./components/index.ts";
export { PresetEquipmentStrip, RarityBadge } from "./components/index.ts";
export { RealmCardIcon, RealmCardIdentity } from "./components/index.ts";
export { RealmCardRecipeDisplay } from "./components/index.ts";
export { RealmCardRecipeSlots } from "./components/index.ts";
export { RealmCardTile, ResourceCounter } from "./components/index.ts";
export { RoleSwitcher, RuleFlowCard } from "./components/index.ts";
export { RuleFlowEditor, SceneBannerBackdrop } from "./components/index.ts";
export { ScopedSyncControl, ShikigamiAvatar } from "./components/index.ts";
export { ShikigamiCard, ShikigamiThemeCard } from "./components/index.ts";
export { ShikigamiThemeGallery, SkillBadge } from "./components/index.ts";
export { SkillList, SkillTooltip } from "./components/index.ts";
export { SoulDropWeekStrip, SoulPieceCard } from "./components/index.ts";
export { SoulRadarChart, SoulSlotWheel } from "./components/index.ts";
export { SpeedHeadTailCard, StatBoundsEditor } from "./components/index.ts";
export { SpeedOrderTimeline, extractRoleInitial } from "./components/index.ts";
export { getSkillUpgrades, getUpgradeStatus } from "./components/index.ts";
export { resolveRealmCardIcon } from "./components/index.ts";
export { resolveSafeRoleAvatarUrl } from "./components/index.ts";
export { resolveSafeRoleFrameUrl } from "./components/index.ts";
export { useGameAssetImage } from "./components/index.ts";
export type {
  AccountCompareCell,
  AccountCompareRow,
} from "./components/index.ts";
export type {
  AccountRoleAvatarProps,
  AccountRoleAvatarSize,
  AccountRoleCapsuleProps,
} from "./components/index.ts";
export type { AppearanceCardProps } from "./components/index.ts";
export type { CreatorPlatformCardProps } from "./components/index.ts";
export type { DamageBonusFieldsProps } from "./components/index.ts";
export type { DamageBonusLegacyProps } from "./components/index.ts";
export type { DamageBonusToggleProps } from "./components/index.ts";
export type { DuelRankBadgeProps } from "./components/index.ts";
export type { DynamicStatBoundsEditorProps } from "./components/index.ts";
export type { EnhancePipProps } from "./components/index.ts";
export type { ExtraBonusPanelProps } from "./components/index.ts";
export type { FengmoAnswerCardProps } from "./components/index.ts";
export type { FosterRecordEntry } from "./components/index.ts";
export type { FosterRecordKind } from "./components/index.ts";
export type { FosterRecordListProps } from "./components/index.ts";
export type { FengmoMiniWindowProps } from "./components/index.ts";
export type { FengmoOpacityTier } from "./components/index.ts";
export type { GameAssetImageConfig } from "./components/index.ts";
export type { GameAssetImgProps } from "./components/index.ts";
export type { GameAssetImageProviderProps } from "./components/index.ts";
export type { HonorBadgeCardProps } from "./components/index.ts";
export type { HunlingCardProps } from "./components/index.ts";
export type { LineupAvatarKind } from "./components/index.ts";
export type { LineupAvatarProps } from "./components/index.ts";
export type { LineupMemberCardProps } from "./components/index.ts";
export type { LineupMemberGridProps } from "./components/index.ts";
export type { LineupMemberSlot } from "./components/index.ts";
export type { LineupMemberSummaryProps } from "./components/index.ts";
export type { LineupOneImageBoardProps } from "./components/index.ts";
export type { LineupSlotCardProps } from "./components/index.ts";
export type { LineupSoulLoadoutProps } from "./components/index.ts";
export type { LineupSummaryMember } from "./components/index.ts";
export type {
  MonitorActualOutline,
  MonitorLayoutCanvasProps,
  MonitorLayoutPreset,
  MonitorTilePickerItem,
  MonitorTilePickerProps,
  MonitorWorkArea,
  ResolvedMonitorGeometry,
  ResolvedTileBox,
  WindowInsetBorders,
} from "./components/index.ts";
export type { MultiAccountCompareDialogProps } from "./components/index.ts";
export type { PetFanActionId, RadarAxisPoint } from "./components/index.ts";
export type { PetFanCharacterOption } from "./components/index.ts";
export type { PetFanContextMenuProps } from "./components/index.ts";
export type { PetFanPresetOption } from "./components/index.ts";
export type { PresetEquipmentStripProps } from "./components/index.ts";
export type { RarityBadgeProps, RarityBadgeSize } from "./components/index.ts";
export type { RealmCardIconProps } from "./components/index.ts";
export type { RealmCardIconSize } from "./components/index.ts";
export type { RealmCardIdentityProps } from "./components/index.ts";
export type { RealmCardOutputPreview } from "./components/index.ts";
export type { RealmCardRecipeDisplayProps } from "./components/index.ts";
export type { RealmCardRecipeSlotData } from "./components/index.ts";
export type { RealmCardRecipeSlotsProps } from "./components/index.ts";
export type { RealmCardSlotInput } from "./components/index.ts";
export type { RealmCardTileProps } from "./components/index.ts";
export type { ResourceCounterProps } from "./components/index.ts";
export type { RolePrimaryControl } from "./components/index.ts";
export type { RoleSwitcherOption } from "./components/index.ts";
export type { RoleSwitcherProps } from "./components/index.ts";
export type { RuleFlowCardProps } from "./components/index.ts";
export type { RuleFlowEditorProps } from "./components/index.ts";
export type { RuleImportMergeMode } from "./components/index.ts";
export type { SceneBannerBackdropProps } from "./components/index.ts";
export type { SceneParticleTheme } from "./components/index.ts";
export type { SceneVeilLevel } from "./components/index.ts";
export type { ScopedSyncControlProps } from "./components/index.ts";
export type { ShikigamiAvatarProps } from "./components/index.ts";
export type { ShikigamiCardProps } from "./components/index.ts";
export type {
  ShikigamiThemeCardProps,
  ThemeGalleryVariant,
} from "./components/index.ts";
export type { ShikigamiThemeGalleryProps } from "./components/index.ts";
export type { SkillBadgeProps } from "./components/index.ts";
export type { SkillDisplayDetail } from "./components/index.ts";
export type { SkillDisplayEffect } from "./components/index.ts";
export type { SkillDisplayItem } from "./components/index.ts";
export type { SkillDisplayLevel } from "./components/index.ts";
export type { SkillListProps, SkillTooltipProps } from "./components/index.ts";
export type { SkillUpgradeStatus } from "./components/index.ts";
export type { SoulDiscardRuleItem } from "./components/index.ts";
export type { SoulDropDaySchedule } from "./components/index.ts";
export type { SoulDropWeekStripProps } from "./components/index.ts";
export type { SoulDropWeekday } from "./components/index.ts";
export type { SoulPieceCardProps } from "./components/index.ts";
export type { SoulRadarChartProps } from "./components/index.ts";
export type { SoulSetComposeMode } from "./components/index.ts";
export type { SoulSlotWheelProps } from "./components/index.ts";
export type { SoulSubstatItem, StatBoundRule } from "./components/index.ts";
export type { SoulWheelSlotData } from "./components/index.ts";
export type { SpeedHeadTailCardProps } from "./components/index.ts";
export type { SpeedOrderTimelineProps } from "./components/index.ts";
export type { SpeedSoulChipItem } from "./components/index.ts";
export type { StatBoundsEditorProps } from "./components/index.ts";
export type { StatBoundsLegacyProps } from "./components/index.ts";
export type { WindowTileRect } from "./components/index.ts";
