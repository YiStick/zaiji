/** @file @zaiji/ui 通用设计系统显式具名公开出口（67+ 类组件 + 种子/中性表面 OKLCH 引擎 + 125 图标）。 */
import { LOGGER_PACKAGE_ID } from "@zaiji/logger";

/** 设计系统子包稳定标识。 */
export const UI_PACKAGE_ID = "@zaiji/ui" as const;
/** 设计系统依赖的底层日志包标识。 */
export const UI_UPSTREAM_LOGGER = LOGGER_PACKAGE_ID;

/** 布局、字体与动效层级令牌。 */
export { DENSITY_PRESETS, RADIUS_PRESETS } from "./tokens/layout-tokens.ts";
export { PAGE_SKELETON_SPECS, SPACE_SCALE_PX } from "./tokens/layout-tokens.ts";
export { normalizeDesignStyleId } from "./tokens/layout-tokens.ts";
export { resolveRadiusPreset } from "./tokens/layout-tokens.ts";
export type { DensityMode, DesignStyleId } from "./tokens/layout-tokens.ts";
export type { LegacyDesignStyleId } from "./tokens/layout-tokens.ts";
export type { PageSkeletonKind, RadiusMode } from "./tokens/layout-tokens.ts";
export type { ResolvedRadiusPreset } from "./tokens/layout-tokens.ts";
export { FONT_FAMILY_TOKENS } from "./tokens/typography-tokens.ts";
export {
  FONT_SCALE_FACTORS,
  FONT_SCALE_PRESETS,
  FONT_SIZE_PX_DEFAULT,
  FONT_SIZE_PX_MAX,
  FONT_SIZE_PX_MIN,
  FONT_SIZE_PX_PRESETS,
  FONT_STYLE_MODES,
  clampFontSizePx,
  fontScaleToSizePx,
  fontSizePxToScaleFactor,
  isFontScaleMode,
  isFontStyleMode,
  sizePxToFontScale,
} from "./tokens/typography-tokens.ts";
export { FONT_WEIGHT_TOKENS } from "./tokens/typography-tokens.ts";
export { TYPOGRAPHY_SCALE } from "./tokens/typography-tokens.ts";
export type {
  FontScaleMode,
  FontScalePreset,
  FontStyleMode,
  FontStylePreset,
} from "./tokens/typography-tokens.ts";
export type { TypographyRoleId } from "./tokens/typography-tokens.ts";
export { CHART_PALETTE_DARK } from "./tokens/elevation-motion-tokens.ts";
export { CHART_PALETTE_LIGHT } from "./tokens/elevation-motion-tokens.ts";
export { MOTION_DURATION_MS } from "./tokens/elevation-motion-tokens.ts";
export { MOTION_EASING_TOKENS } from "./tokens/elevation-motion-tokens.ts";
export { SEMANTIC_STATUS_COLORS } from "./tokens/elevation-motion-tokens.ts";
export { STYLE_MOTION_PRESETS } from "./tokens/elevation-motion-tokens.ts";
export { Z_INDEX_TOKENS } from "./tokens/elevation-motion-tokens.ts";
export type { StyleMotionSpec } from "./tokens/elevation-motion-tokens.ts";
export type { ZIndexLayerKey } from "./tokens/elevation-motion-tokens.ts";

/** OKLCH 外观编译引擎、预置配方与 WCAG 对比度护栏。 */
export { DESIGN_STYLE_META, NEUTRAL_SURFACE_PRESETS } from "./engine/index.ts";
export { SEED_COLOR_PRESETS, STYLE_DEFAULT_RECIPES } from "./engine/index.ts";
export { SYSTEM_APPEARANCE_RECIPE } from "./engine/index.ts";
export { WCAG_CONTRAST_GUARDRAILS } from "./engine/index.ts";
export { applyAppearanceToElement, compileAppearance } from "./engine/index.ts";
export { buildBrandScaleVars, buildGeometryCssVars } from "./engine/index.ts";
export {
  buildNeutralScaleVars,
  compositeHexOver,
  contrastRatio,
} from "./engine/index.ts";
export { createSeedAppearanceRecipe } from "./engine/index.ts";
export {
  ensureContrastAgainstAll,
  ensureSolidButtonPair,
} from "./engine/index.ts";
export { getStyleDefaultRecipe, hexToOklch, hexToRgb } from "./engine/index.ts";
export { hexToRgbTriplet, isNeutralSurfaceId } from "./engine/index.ts";
export { isStyleDefaultRecipeId, mixOklab } from "./engine/index.ts";
export { oklchToHex, rgbToHex } from "./engine/index.ts";
export { parseAppearanceRecipe, relativeLuminance } from "./engine/index.ts";
export { resolveNeutralSurfacePreset } from "./engine/index.ts";
export { resolveRecipeSwatches } from "./engine/index.ts";
export type { AppearanceRecipe, AppearanceRecipeKind } from "./engine/index.ts";
export type { AppearanceSeeds, ApplyAppearanceInput } from "./engine/index.ts";
export type { CompileAppearanceOptions } from "./engine/index.ts";
export type { CompiledAppearance } from "./engine/index.ts";
export type { NeutralSurfaceId, NeutralSurfacePreset } from "./engine/index.ts";
export type { OklchColor, RecipeColorSwatch } from "./engine/index.ts";
export type { SeedColorPreset, SolidButtonColorPair } from "./engine/index.ts";

/** 通用矢量图标与内容平台徽标。 */
export { UI_ICON_SIZE_PX } from "./icons/types.ts";
export type { CreatorPlatformId, UiIconSize } from "./icons/types.ts";
export { UI_ICONS_CATALOG, UI_ICON_NAMES, UiIcon } from "./icons/UiIcon.tsx";
export type { UiIconName } from "./icons/UiIcon.tsx";
export { CREATOR_PLATFORMS, PlatformIcon } from "./icons/PlatformIcon.tsx";

/** 基础原子原语（按钮、表单、进度、展示与交互）。 */
export { Accordion, Avatar, Badge, Button, Card } from "./base/index.ts";
export { Checkbox, ChoiceMenu, Collapse, ColorSwatch } from "./base/index.ts";
export { CopyButton, CopyText, Divider, DragHandle } from "./base/index.ts";
export { DraggableBox, DropZone, Field, FilterChip } from "./base/index.ts";
export { IconButton, Input, Kbd, NumberInput } from "./base/index.ts";
export { ProgressBar, ProgressBarBlock, ProgressRing } from "./base/index.ts";
export { RadioGroup, SegmentedControl, Skeleton } from "./base/index.ts";
export { Slider, SpeechBubble, Spinner, Stamp, Tabs } from "./base/index.ts";
export { Switch, Textarea, Tooltip, truncateMiddle } from "./base/index.ts";
export type { ButtonProps, ButtonSize, ButtonVariant } from "./base/index.ts";
export type { InputProps, InputVariant } from "./base/index.ts";
export type { ChoiceMenuProps, ChoiceOption } from "./base/index.ts";
export type { CopyButtonProps, ProgressBarBlockProps } from "./base/index.ts";
export type { SegmentedOption, TooltipProps } from "./base/index.ts";

/** 页面级与区块级布局骨架原语。 */
export { FilterToolbar, PageContainer, PageHeader } from "./layout/index.ts";
export { ResponsiveGrid, ScrollTableBox, SplitPane } from "./layout/index.ts";
export { SectionHeader, StickyActionBar } from "./layout/index.ts";
export { WorkbenchGrid } from "./layout/index.ts";
export type { PageHeaderHelp, PageHeaderProps } from "./layout/index.ts";
export type { PageHeaderVariant, SectionHeaderProps } from "./layout/index.ts";
export type { WorkbenchGridColumns } from "./layout/index.ts";
export type { WorkbenchGridProps } from "./layout/index.ts";

/** 复合公共组件（弹框、浮层、表格、检索、导航与引导）。 */
export { Breadcrumb, CommandSearch, ConfirmDialog } from "./common/index.ts";
export { ConfirmPopover, ContextMenu } from "./common/index.ts";
export { DataTable, Dialog } from "./common/index.ts";
export { DirectoryPicker, Drawer } from "./common/index.ts";
export { EmptyState, ErrorState } from "./common/index.ts";
export { FanMenu, FileDropzone } from "./common/index.ts";
export { FileTrigger, GanttCalendar } from "./common/index.ts";
export { HelpTooltip, KeyValueList, ListPagination } from "./common/index.ts";
export { MetricStrip, NavFlyoutMenu, NavItemButton } from "./common/index.ts";
export { NavMenu, NoticeBanner } from "./common/index.ts";
export { OperationNotice, Popover } from "./common/index.ts";
export { QrCodeCard, SearchBar } from "./common/index.ts";
export { Sidebar, SkeletonScreen } from "./common/index.ts";
export { SortableList, SortableOverlay, StatusDot } from "./common/index.ts";
export { StepTracker, Table, TableBody, TableCell } from "./common/index.ts";
export { TableHead, TableHeaderCell, TableRow } from "./common/index.ts";
export { TaskProgressDialog, Tour, computeFanLayout } from "./common/index.ts";
export {
  computeDialogOrigin,
  computeFloatingPosition,
  computeSortableDisplacements,
  ensureDialogOriginTracker,
  getUnscaledPanelRect,
  resetDialogOriginRecord,
  resolveDialogOriginPoint,
  spawnDialogExitGhost,
  useDialogExitGhost,
  useDialogOrigin,
} from "./common/index.ts";
export { describeAnnularSector, hitTestFanBlade } from "./common/index.ts";
export { filterCommandSearchItems } from "./common/index.ts";
export { resolveAdaptiveFanArc } from "./common/index.ts";
export {
  splitHighlightSegments,
  usePointerSortable,
  usePresence,
} from "./common/index.ts";
export type { CommandSearchItem, CommandSearchMode } from "./common/index.ts";
export type { CommandSearchProps, ConfirmDialogProps } from "./common/index.ts";
export type { ConfirmDialogTone, DataTableColumn } from "./common/index.ts";
export type {
  DialogOriginPoint,
  DialogProps,
  DialogRectLike,
  DialogSize,
  DialogTransformOrigin,
  FanMenuItem,
} from "./common/index.ts";
export type {
  FanLayoutResult,
  FanMenuProps,
  FanMenuSpread,
  FanStageRect,
} from "./common/index.ts";
export type { FileTriggerProps, FloatingPlacement } from "./common/index.ts";
export type { HelpTooltipProps, HonestDataState } from "./common/index.ts";
export type {
  MetricItem,
  NavFlyoutItem,
  NavFlyoutMenuProps,
} from "./common/index.ts";
export type {
  NavItemButtonProps,
  NavItemLevel,
  NavMenuItem,
} from "./common/index.ts";
export type { NoticeTone, OperationNoticeItem } from "./common/index.ts";
export type {
  PointerSortableActiveDrag,
  PointerSortableHandleProps,
  PointerSortableItemProps,
  PointerSortableResult,
  SortableDisplacement,
  SortableOverlayProps,
  SortableRect,
  UsePointerSortableOptions,
} from "./common/index.ts";
export type { PresenceResult, PresenceState, RectBox } from "./common/index.ts";
export type { SkeletonPreset, TableBodyProps } from "./common/index.ts";
export type { TableCellAlign, TableCellProps } from "./common/index.ts";
export type { TableHeadProps, TableHeaderCellProps } from "./common/index.ts";
export type { TableProps, TableRowProps } from "./common/index.ts";
export type { TableSortState, TourProps, TourStep } from "./common/index.ts";
