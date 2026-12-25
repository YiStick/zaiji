/** @file 全量组件与 3D 引擎子组件结构化分类清单数据源。 */
import type { PlaygroundViewId } from "./playground-routes.tsx";

export interface ComponentRegistryEntry {
  readonly name: string;
  readonly zh: string;
  readonly pkg: "@zaiji/ui" | "@zaiji/game-assets" | "@zaiji/stage3d";
  readonly category: string;
  readonly routeId: PlaygroundViewId;
}

function grp(
  pkg: ComponentRegistryEntry["pkg"],
  category: string,
  routeId: PlaygroundViewId,
  specs: readonly string[],
): ComponentRegistryEntry[] {
  return specs.map((raw) => {
    const [name = raw, zh = raw] = raw.split(":");
    return { name, zh, pkg, category, routeId };
  });
}

/** 行业标准分类组件索引总表（全量覆盖 @zaiji/ui + @zaiji/game-assets + @zaiji/stage3d）。 */
export const PLAYGROUND_COMPONENT_REGISTRY: readonly ComponentRegistryEntry[] =
  [
    ...grp("@zaiji/ui", "通用 General", "comp-general", [
      "Button:语义动作按钮",
      "IconButton:无障碍纯图标按钮",
      "Badge:六语义胶囊徽章",
      "Stamp:和风朱砂方印",
      "FilterChip:计数筛选芯片",
      "Avatar:首字回退头像",
      "ColorSwatch:基因检视色块",
      "Kbd:快捷键键帽",
      "CopyText:中间省略复制器",
      "Divider:细线分割器",
      "Spinner:合成层旋转指示",
    ]),
    ...grp("@zaiji/ui", "通用 General", "icons", [
      "UiIcon:121 通用矢量标",
      "PlatformIcon:4 平台品牌彩标",
    ]),
    ...grp("@zaiji/ui", "布局 Layout", "comp-layout", [
      "Card:L2 主卡 / L1 凹槽",
      "PageContainer:四骨架页面容器",
      "PageHeader:三形态标准页头",
      "FilterToolbar:筛选控制工具条（可选吸顶）",
      "SplitPane:容器查询双栏",
      "ResponsiveGrid:四预设响应网格",
      "StickyActionBar:实底吸底动作栏",
      "ScrollTableBox:横滚宽表隔离盒",
      "Collapse:单面板折叠盒",
      "Accordion:手风琴折叠组",
    ]),
    ...grp("@zaiji/ui", "导航 Navigation", "comp-navigation", [
      "Sidebar:三档响应式侧栏",
      "NavMenu:多级可展开菜单",
      "NavFlyoutMenu:折叠态浮层子菜单",
      "FanMenu:和风扇形径向菜单",
      "Breadcrumb:顶栏路径面包屑",
      "Tabs:三风格自适应页签",
      "SegmentedControl:键盘分段切换器",
      "StepTracker:多步流程跟踪条",
      "ListPagination:等宽列表分页器",
    ]),
    ...grp("@zaiji/ui", "数据录入 Entry", "comp-data-entry", [
      "CommandSearch:Ctrl+K 全局快捷搜索面板",
      "SearchBar:快捷键检索输入栏",
      "Field:标签帮助包装域",
      "Input:单行文本输入",
      "NumberInput:高精度步进数框",
      "Textarea:多行文本输入",
      "Checkbox:零抖动三风格勾选",
      "Switch:胶囊拨动开关",
      "RadioGroup:方向键单选组",
      "Slider:区间步进滑块",
      "ChoiceMenu:单多选搜索下拉",
      "DirectoryPicker:本地目录选择器",
      "FileDropzone:拖拽文件导入区",
      "DraggableBox:原子拖拽载荷盒",
      "DropZone:拖拽放置高亮槽",
      "DragHandle:六点拖拽抓手",
    ]),
    ...grp("@zaiji/ui", "数据展示 Display", "comp-data-display", [
      "MetricStrip:KPI 指标横带",
      "KeyValueList:四态诚实键值表",
      "StatusDot:语义状态圆点",
      "DataTable:排序勾选数据表",
      "SortableList:双模可排序列表",
      "GanttCalendar:周期排期甘特轴",
      "QrCodeCard:8px 白静区二维码",
      "SpeechBubble:实底尾尖对话泡",
      "Tooltip:即时文字提示泡",
      "Popover:边界避障气泡层",
    ]),
    ...grp("@zaiji/ui", "反馈浮层 Feedback", "comp-feedback", [
      "NoticeBanner:页内四级状态横幅",
      "OperationNotice:右上角非阻塞通知",
      "ConfirmPopover:轻量二次确认泡",
      "ContextMenu:桌面右键快捷菜单",
      "Dialog:居中模态对话框",
      "Drawer:右侧三档滑出抽屉",
      "TaskProgressDialog:长耗时任务进度框",
      "ProgressBar:线性语义进度条",
      "ProgressRing:环形完成度仪表",
      "EmptyState:三段式空状态",
      "ErrorState:异常诊断恢复态",
      "Skeleton:基础层原子几何骨架块",
      "SkeletonScreen:8 预设同构骨架屏",
      "Tour:合成层漫游引导",
    ]),
    ...grp("@zaiji/game-assets", "业务 Domain", "dom-lineup-souls", [
      "LineupOneImageBoard:阵容一图流看板",
      "LineupSlotCard:阵容单式神槽卡",
      "LineupSoulLoadout:阵容配装摘要微表",
      "SpeedOrderTimeline:出手配速时间轴",
      "PresetEquipmentStrip:预设装配摘要条",
      "SoulSlotWheel:原生六号位轮盘",
      "SoulPieceCard:单枚御魂属性卡",
      "EnhancePip:御魂强化次数珠",
      "SoulRadarChart:六维收益星盘图",
      "SpeedHeadTailCard:满速头尾极值卡",
      "StatBoundsEditor:属性上下限编辑",
      "DamageBonusFields:伤害加成输入组",
      "SoulDropWeekStrip:周常掉落速查条",
      "RuleFlowEditor:积木式整理编辑器",
      "RuleFlowCard:单条整理规则积木卡",
    ]),
    ...grp("@zaiji/game-assets", "业务 Domain", "dom-account-assets", [
      "AccountRoleCapsule:顶栏角色同步胶囊",
      "ScopedSyncControl:8 域局部同步面板",
      "MultiAccountCompareDialog:多角色横向对比框",
      "ShikigamiCard:式神养成藏品卡",
      "ShikigamiRosterCard:式神总览横卡",
      "RarityBadge:七品级原版字形标",
      "SkillBadge:技能满级微标",
      "ResourceCounter:四态资源计数器",
      "RealmCardTile:结界卡星级磁贴",
      "RealmCardRecipeSlots:结界卡 3+1 合成槽",
      "DuelRankBadge:斗技段位徽章",
      "HunlingCard:契灵星级卡片",
      "AppearanceCard:典藏姿度外观卡",
      "HonorBadgeCard:荣誉印记卡片",
    ]),
    ...grp("@zaiji/game-assets", "业务 Domain", "colors", [
      "ShikigamiThemeGallery:式神配方画廊",
    ]),
    ...grp("@zaiji/game-assets", "业务 Domain", "icons", [
      "GameNavIcon:23 页和风导航标",
      "PetMenuIcon:桌崽右键和风标",
      "GameAssetIcon:原画破图回退容器",
    ]),
    ...grp("@zaiji/game-assets", "业务 Domain", "dom-tools-scenes", [
      "PetFanContextMenu:桌崽扇形右键菜单",
      "MonitorLayoutCanvas:多屏排布画布",
      "CreatorPlatformCard:攻略作者推荐卡",
      "FengmoMiniWindow:逢魔悬浮查题小窗",
      "FengmoAnswerCard:逢魔单条答案复制卡",
      "SceneBannerBackdrop:5 层官网动态绘卷",
    ]),
    ...grp("@zaiji/stage3d", "3D 舞台 Engine", "stage3d", [
      "Stage3DStudio:双分支五维 3D 工作台",
      "Stage3DViewport:帧率节流透明 3D 视口",
      "Stage3DCharacterPicker:双分支角色与 4 档画质消耗条",
      "Stage3DShikigamiPicker:式神模型角色选择器",
      "Stage3DOnmyojiPicker:阴阳师与英杰角色选择器",
      "Stage3DSkinSelector:皮肤包与五态切换栏",
      "Stage3DBackdropSelector:式神专属背景触发栏",
      "Stage3DTotemSelector:阴阳师守护御灵选择器",
      "Stage3DActionPanel:骨骼动作分类播放面板",
      "Stage3DDialoguePanel:角色语音台词管理面板",
      "Stage3DSpeechBubble:3D 舞台气泡台词浮层",
      "Stage3DStateOverlay:舞台五态状态遮罩",
    ]),
  ];
