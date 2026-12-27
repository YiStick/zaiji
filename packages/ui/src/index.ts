/** @file @zaiji/ui 通用设计系统显式具名公开出口（67+ 类组件 + 种子/中性表面 OKLCH 引擎 + 125 图标）。 */
import { LOGGER_PACKAGE_ID } from "@zaiji/logger";

/** 设计系统子包稳定标识。 */
export const UI_PACKAGE_ID = "@zaiji/ui" as const;
/** 设计系统依赖的底层日志包标识。 */
export const UI_UPSTREAM_LOGGER = LOGGER_PACKAGE_ID;

/** 布局、字体与动效层级令牌。 */
export { DENSITY_PRESETS, RADIUS_PRESETS } from "./tokens/layout-tokens.ts";
export { PAGE_SKELETON_SPECS, SPACE_SCALE_PX } from "./tokens/layout-tokens.ts";
export {
  normalizeDesignStyleId,
  resolveRadiusPreset,
} from "./tokens/layout-tokens.ts";
export type {
  DensityMode,
  DesignStyleId,
  LegacyDesignStyleId,
  PageSkeletonKind,
  RadiusMode,
  ResolvedRadiusPreset,
} from "./tokens/layout-tokens.ts";
export {
  FONT_FAMILY_TOKENS,
  FONT_SCALE_FACTORS,
  FONT_SCALE_PRESETS,
  FONT_SIZE_PX_DEFAULT,
  FONT_SIZE_PX_MAX,
  FONT_SIZE_PX_MIN,
  FONT_SIZE_PX_PRESETS,
  FONT_STYLE_MODES,
  FONT_WEIGHT_TOKENS,
  TYPOGRAPHY_SCALE,
  clampFontSizePx,
  fontScaleToSizePx,
  fontSizePxToScaleFactor,
  isFontScaleMode,
  isFontStyleMode,
  sizePxToFontScale,
  type FontScaleMode,
  type FontScalePreset,
  type FontStyleMode,
  type FontStylePreset,
  type TypographyRoleId,
} from "./tokens/typography-tokens.ts";
export {
  CHART_PALETTE_DARK,
  CHART_PALETTE_LIGHT,
  MOTION_DURATION_MS,
  MOTION_EASING_TOKENS,
  SEMANTIC_STATUS_COLORS,
  STYLE_MOTION_PRESETS,
  Z_INDEX_TOKENS,
  type StyleMotionSpec,
  type ZIndexLayerKey,
} from "./tokens/elevation-motion-tokens.ts";

/** OKLCH 外观编译引擎、预置配方与 WCAG 对比度护栏。 */
export { DESIGN_STYLE_META, NEUTRAL_SURFACE_PRESETS } from "./engine/index.ts";
export { SEED_COLOR_PRESETS, STYLE_DEFAULT_RECIPES } from "./engine/index.ts";
export {
  SYSTEM_APPEARANCE_RECIPE,
  WCAG_CONTRAST_GUARDRAILS,
} from "./engine/index.ts";
export { applyAppearanceToElement, compileAppearance } from "./engine/index.ts";
export { buildBrandScaleVars, buildGeometryCssVars } from "./engine/index.ts";
export {
  buildNeutralScaleVars,
  compositeHexOver,
  contrastRatio,
} from "./engine/index.ts";
export {
  createSeedAppearanceRecipe,
  ensureContrastAgainstAll,
  ensureSolidButtonPair,
} from "./engine/index.ts";
export { getStyleDefaultRecipe, hexToOklch, hexToRgb } from "./engine/index.ts";
export { hexToRgbTriplet, isNeutralSurfaceId } from "./engine/index.ts";
export { isStyleDefaultRecipeId, mixOklab } from "./engine/index.ts";
export { oklchToHex, rgbToHex, relativeLuminance } from "./engine/index.ts";
export {
  parseAppearanceRecipe,
  resolveNeutralSurfacePreset,
  resolveRecipeSwatches,
} from "./engine/index.ts";
export type { AppearanceRecipe, AppearanceRecipeKind } from "./engine/index.ts";
export type { AppearanceSeeds, ApplyAppearanceInput } from "./engine/index.ts";
export type {
  CompileAppearanceOptions,
  CompiledAppearance,
} from "./engine/index.ts";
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
export type {
  WorkbenchGridColumns,
  WorkbenchGridProps,
} from "./layout/index.ts";

/** 复合公共组件（弹框、浮层、表格、检索、导航与引导）。 */
export { Breadcrumb, CommandSearch, ConfirmDialog } from "./common/index.ts";
export { ConfirmPopover, ContextMenu, DataTable } from "./common/index.ts";
export { Dialog, DirectoryPicker, Drawer } from "./common/index.ts";
export { EmptyState, ErrorState, FanMenu } from "./common/index.ts";
export { FileDropzone, FileTrigger, GanttCalendar } from "./common/index.ts";
export { HelpTooltip, KeyValueList, ListPagination } from "./common/index.ts";
export { MetricStrip, NavFlyoutMenu, NavItemButton } from "./common/index.ts";
export { NavMenu, NoticeBanner, OperationNotice } from "./common/index.ts";
export { Popover, QrCodeCard, SearchBar } from "./common/index.ts";
export { Sidebar, SkeletonScreen, SortableList } from "./common/index.ts";
export { SortableOverlay, StatusDot, StepTracker } from "./common/index.ts";
export { Table, TableBody, TableCell, TableHead } from "./common/index.ts";
export { TableHeaderCell, TableRow, Tour } from "./common/index.ts";
export { TaskProgressDialog, computeFanLayout } from "./common/index.ts";
export { computeDialogOrigin, useDialogOrigin } from "./common/index.ts";
export { computeFloatingPosition, hitTestFanBlade } from "./common/index.ts";
export { computeSortableDisplacements } from "./common/index.ts";
export { describeAnnularSector, usePointerSortable } from "./common/index.ts";
export { ensureDialogOriginTracker } from "./common/index.ts";
export { filterCommandSearchItems, useModalFocusTrap } from "./common/index.ts";
export { getUnscaledPanelRect, registerOverlayLayer } from "./common/index.ts";
export { resetDialogOriginRecord, useDialogExitGhost } from "./common/index.ts";
export { resolveAdaptiveFanArc, spawnDialogExitGhost } from "./common/index.ts";
export { resolveDialogOriginPoint } from "./common/index.ts";
export { splitHighlightSegments, usePresence } from "./common/index.ts";
export { useOverlayEscapeLayer } from "./common/index.ts";
export type { CommandSearchItem, CommandSearchMode } from "./common/index.ts";
export type { CommandSearchProps, ConfirmDialogProps } from "./common/index.ts";
export type { ConfirmDialogTone, DataTableColumn } from "./common/index.ts";
export type { DialogOriginPoint, DialogRectLike } from "./common/index.ts";
export type { DialogProps, DialogSize, FanMenuItem } from "./common/index.ts";
export type { DialogTransformOrigin, NoticeTone } from "./common/index.ts";
export type { FanLayoutResult, FanMenuProps } from "./common/index.ts";
export type { FanMenuSpread, FanStageRect } from "./common/index.ts";
export type { FileTriggerProps, FloatingPlacement } from "./common/index.ts";
export type { HelpTooltipProps, HonestDataState } from "./common/index.ts";
export type { MetricItem, NavFlyoutItem } from "./common/index.ts";
export type { NavFlyoutMenuProps, NavMenuItem } from "./common/index.ts";
export type { NavItemButtonProps, NavItemLevel } from "./common/index.ts";
export type {
  OperationNoticeItem,
  OverlayEscapeLayer,
} from "./common/index.ts";
export type {
  PointerSortableActiveDrag,
  PointerSortableHandleProps,
  PointerSortableItemProps,
  PointerSortableResult,
  SortableDisplacement,
  SortableOverlayProps,
  SortableRect,
  UseModalFocusTrapOptions,
  UsePointerSortableOptions,
} from "./common/index.ts";
export type { PresenceResult, PresenceState, RectBox } from "./common/index.ts";
export type { SkeletonPreset, TableBodyProps } from "./common/index.ts";
export type { TableCellAlign, TableCellProps } from "./common/index.ts";
export type { TableHeadProps, TableHeaderCellProps } from "./common/index.ts";
export type { TableProps, TableRowProps } from "./common/index.ts";
export type { TableSortState, TourProps, TourStep } from "./common/index.ts";
