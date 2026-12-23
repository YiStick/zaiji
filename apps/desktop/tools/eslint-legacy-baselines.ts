/** @file 存量冻结基线：记录启用新 ESLint 规则前已存在的静态数组下标 key 文件，严禁新增条目。 */

/** 桌面端存量数组下标 key 冻结名单（仅限既有静态列表/步骤视图，新文件一律禁止）。 */
export const DESKTOP_LEGACY_INDEX_KEY_FILES: readonly string[] = [
  'src/features/account-read/components/AchievementRewards.tsx',
  'src/features/fengmo/QuestionDetail.tsx',
  'src/features/growth-calendar/components/DropRateGuideDialog.tsx',
  'src/features/lineup-recommendations/components/RecommendationMemberLoadout.tsx',
  'src/features/realm-card-synthesis/components/GameSynthesisPlans.tsx',
  'src/features/realm-card-synthesis/components/SynthesisStepItem.tsx',
  'src/features/soul-calculator/components/CalculatorResult.tsx',
  'src/features/soul-calculator/components/RecipeInputs.tsx',
  'src/features/soul-calculator/components/ResultDialog.tsx',
  'src/features/soul-calculator/components/TeamRelationEditor.tsx',
  'src/features/soul-calculator/components/WorkbenchResultPanel.tsx',
  'src/features/soul-discard/components/SchemeRulesDialog.tsx',
  'src/features/team-presets/components/PresetEquipmentSummary.tsx',
  'src/features/team-presets/components/SoulPlanDetails.tsx',
  'src/shared/components/AppTopbar.tsx',
];

/** 五大内部子包存量数组下标 key 冻结名单（仅限既有骨架/静态图标图层，新文件一律禁止）。 */
export const PACKAGE_LEGACY_INDEX_KEY_FILES: readonly string[] = [
  'packages/game-assets/src/components/CosmeticAndRankCards.tsx',
  'packages/game-assets/src/components/FengmoMiniWindow.tsx',
  'packages/game-assets/src/components/FosterRecordList.tsx',
  'packages/game-assets/src/components/RealmCardRecipeDisplay.tsx',
  'packages/game-assets/src/components/RuleFlowEditor.tsx',
  'packages/game-assets/src/components/SceneBannerBackdrop.tsx',
  'packages/game-assets/src/components/SoulPieceAndRadar.tsx',
  'packages/game-assets/src/icons/GameNavIcon.tsx',
  'packages/ui/src/base/Kbd.tsx',
  'packages/ui/src/common/GanttCalendar.tsx',
  'packages/ui/src/common/HelpTooltip.tsx',
  'packages/ui/src/common/QrCodeCard.tsx',
  'packages/ui/src/common/TourCardBody.tsx',
  'packages/ui/src/common/command-search-row.tsx',
  'packages/ui/src/common/skeleton-presets.tsx',
  'packages/ui/src/icons/UiIcon.tsx',
];

/** 禁止 Node.js 工具脚本裸导入的内置模块清单，一律强制使用 node: 前缀。 */
export const BARE_NODE_BUILTIN_IMPORTS = [
  'assert',
  'assert/strict',
  'buffer',
  'child_process',
  'crypto',
  'events',
  'fs',
  'fs/promises',
  'http',
  'https',
  'net',
  'os',
  'path',
  'perf_hooks',
  'process',
  'stream',
  'url',
  'util',
  'zlib',
].map((name) => ({
  name,
  message: `Node.js 工具脚本必须使用 node:${name} 前缀导入内置模块。`,
}));
