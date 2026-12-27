/** @file @zaiji/ui 26 类复合公共组件与边界自适应定位引擎显式具名出口。 */

export {
  Breadcrumb,
  type BreadcrumbItem,
  type BreadcrumbProps,
} from "./Breadcrumb.tsx";
export {
  CommandSearch,
  CommandSearchPanel,
  filterCommandSearchItems,
  splitHighlightSegments,
  type CommandSearchItem,
  type CommandSearchMode,
  type CommandSearchPanelProps,
  type CommandSearchProps,
} from "./CommandSearch.tsx";
export {
  ConfirmDialog,
  type ConfirmDialogProps,
  type ConfirmDialogTone,
} from "./ConfirmDialog.tsx";
export {
  ContextMenu,
  type ContextMenuEntry,
  type ContextMenuProps,
} from "./ContextMenu.tsx";
export { FanMenu, type FanMenuProps } from "./FanMenu.tsx";
export {
  computeFanLayout,
  describeAnnularSector,
  hitTestFanBlade,
  resolveAdaptiveFanArc,
  type FanBladeGeometry,
  type FanLayoutResult,
  type FanMenuItem,
  type FanMenuSpread,
  type FanStageRect,
} from "./fan-menu-geometry.ts";
export {
  DataTable,
  type DataTableColumn,
  type DataTableProps,
  type TableSortState,
} from "./DataTable.tsx";
export { Dialog, type DialogProps, type DialogSize } from "./Dialog.tsx";
export {
  spawnDialogExitGhost,
  useDialogExitGhost,
} from "./dialog-exit-ghost.ts";
export {
  computeDialogOrigin,
  ensureDialogOriginTracker,
  getUnscaledPanelRect,
  resetDialogOriginRecord,
  resolveDialogOriginPoint,
  useDialogOrigin,
  type DialogOriginPoint,
  type DialogRectLike,
  type DialogTransformOrigin,
} from "./dialog-origin.ts";
export { Drawer, type DrawerProps, type DrawerSize } from "./Drawer.tsx";
export {
  EmptyState,
  ErrorState,
  type EmptyStateProps,
  type ErrorStateProps,
} from "./FeedbackStates.tsx";
export {
  DirectoryPicker,
  FileDropzone,
  type DirectoryPickerProps,
  type FileDropzoneProps,
} from "./FileAndPathPickers.tsx";
export { FileTrigger, type FileTriggerProps } from "./FileTrigger.tsx";
export { HelpTooltip, type HelpTooltipProps } from "./HelpTooltip.tsx";
export {
  GanttCalendar,
  type GanttCalendarProps,
  type GanttTaskSpan,
} from "./GanttCalendar.tsx";
export {
  KeyValueList,
  StatusDot,
  type HonestDataState,
  type KeyValueItem,
  type KeyValueListProps,
  type StatusDotProps,
  type StatusDotTone,
} from "./KeyValueAndStatus.tsx";
export {
  MetricStrip,
  StepTracker,
  type MetricItem,
  type MetricStripProps,
  type StepTrackerItem,
  type StepTrackerProps,
} from "./MetricStrip.tsx";
export {
  NavFlyoutMenu,
  type NavFlyoutItem,
  type NavFlyoutMenuProps,
} from "./NavFlyoutMenu.tsx";
export {
  NavItemButton,
  type NavItemButtonProps,
  type NavItemLevel,
} from "./NavItemButton.tsx";
export {
  NavMenu,
  type NavMenuItem,
  type NavMenuProps,
} from "./NavigationShell.tsx";
export { Sidebar, type SidebarProps } from "./Sidebar.tsx";
export {
  NoticeBanner,
  OperationNotice,
  type NoticeBannerProps,
  type NoticeTone,
  type OperationNoticeItem,
  type OperationNoticeProps,
} from "./Notices.tsx";
export { ConfirmPopover, type ConfirmPopoverProps } from "./ConfirmPopover.tsx";
export { Popover, type PopoverProps } from "./Popover.tsx";
export {
  ListPagination,
  SearchBar,
  type ListPaginationProps,
  type SearchBarProps,
} from "./SearchAndPagination.tsx";
export {
  SkeletonScreen,
  type SkeletonPreset,
  type SkeletonScreenProps,
} from "./SkeletonScreen.tsx";
export {
  QrCodeCard,
  SortableList,
  type QrCodeCardProps,
  type SortableListProps,
} from "./SortableAndQr.tsx";
export {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
  type TableBodyProps,
  type TableCellAlign,
  type TableCellProps,
  type TableHeadProps,
  type TableHeaderCellProps,
  type TableProps,
  type TableRowProps,
} from "./Table.tsx";
export {
  TaskProgressDialog,
  type TaskProgressDialogProps,
} from "./TaskProgressDialog.tsx";
export { Tour, type TourProps, type TourStep } from "./Tour.tsx";
export {
  computeFloatingPosition,
  type ArrowMountSide,
  type ComputeFloatingPositionInput,
  type FloatingPlacement,
  type FloatingPositionResult,
  type RectBox,
} from "./floating-position.ts";
export {
  SortableOverlay,
  type SortableOverlayProps,
} from "./SortableOverlay.tsx";
export { computeSortableDisplacements } from "./pointer-sortable-geometry.ts";
export {
  registerOverlayLayer,
  useOverlayEscapeLayer,
  type OverlayEscapeLayer,
} from "./overlay-stack.ts";
export {
  useModalFocusTrap,
  type UseModalFocusTrapOptions,
} from "./use-modal-focus-trap.ts";
export {
  usePointerSortable,
  type PointerSortableActiveDrag,
  type PointerSortableHandleProps,
  type PointerSortableItemProps,
  type PointerSortableResult,
  type SortableDisplacement,
  type SortableRect,
  type UsePointerSortableOptions,
} from "./use-pointer-sortable.ts";
export {
  usePresence,
  type PresenceResult,
  type PresenceState,
} from "./use-presence.ts";
