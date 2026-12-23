/** @file 核对主页面与桌宠的按需加载依赖，报告包含共享依赖的真实首批 JS 大小。 */
import { ok } from 'node:assert/strict';
import { statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { readBuildManifest, staticImports } from './build-manifest.ts';

/** dist、manifest 为当前客户端的离线构建目录及已校验清单。 */
const dist = resolve('dist');
const manifest = readBuildManifest(dist);
ok(
  !Object.keys(manifest).some((key) => /^(tools|tests)\//.test(key)),
  '开发预览或测试进入发布入口',
);
/** startup 是主窗口首批静态依赖；scene 是仅在桌宠需要时加载的三维入口。 */
const startup = staticImports('index.html', manifest);
const scene = 'src/features/desktop-pet/renderer/pet-scene.ts';
const startupFiles = new Set([...startup].map((key) => manifest[key].file));
/** 桌崽组件由两个入口共用，按依赖关系识别共享分片，无需猜测清单键或文件名。 */
const petStartup = staticImports('pet.html', manifest);
const petPreview = manifest['index.html'].dynamicImports?.find(
  (key) => petStartup.has(key) && manifest[key].dynamicImports?.includes(scene),
);
ok(petPreview, '网页桌崽预览缺少按需入口');
ok(!startupFiles.has(manifest[petPreview].file), '主窗口提前加载了网页桌崽预览');
/** 日历、方案、工作台及后台标题分别校验各自的加载时机。 */
const growthCalendar = 'src/features/growth-calendar/GrowthCalendarPage.tsx';
const growthWeek = 'src/features/growth-calendar/components/SoulDropWeek.tsx';
const playerPlans = 'src/features/team-presets/PlayerPlansPage.tsx';
const soulPlans = 'src/features/team-presets/components/SoulPlansPanel.tsx';
const workbench = 'src/features/workbench/WorkbenchPage.tsx';
const versionCalendar = 'src/features/workbench/components/VersionCalendar.tsx';
const noticeParser = 'src/features/workbench/model/official-notice-parser.ts';
const backgroundTitles = 'src/features/multi-launch/services/background-window-titles.ts';
ok(
  [...startup].some((key) => manifest[key].dynamicImports?.includes(backgroundTitles)),
  '后台游戏窗口标题缺少独立加载入口',
);
ok(!startup.has(backgroundTitles), '主窗口提前加载了后台游戏窗口标题');
ok(
  [...startup].some((key) => manifest[key].dynamicImports?.includes(noticeParser)) &&
    !startup.has(noticeParser),
  '官网公告解析器应在检查公告时单独加载',
);
/** pages 不应被主窗口提前载入，首次访问后由各自生命周期管理。 */
const pages = [
  'src/features/account-read/GameAssetsPage.tsx',
  'src/features/multi-launch/MultiLaunchPage.tsx',
  'src/features/soul-calculator/SoulCalculatorPage.tsx',
  'src/features/fengmo/FengmoPage.tsx',
  'src/features/desktop-pet/DesktopPetPage.tsx',
  'src/app/SettingsPage.tsx',
  playerPlans,
  'src/features/lineup-recommendations/LineupRecommendationsPage.tsx',
  'src/features/soul-discard/SoulDiscardPage.tsx',
  workbench,
  'src/features/realm-card-synthesis/RealmCardSynthesisPage.tsx',
  growthCalendar,
];
for (const page of pages) {
  ok(manifest[page], `按需页面未进入离线产物：${page}`);
  ok(manifest['index.html'].dynamicImports?.includes(page), `页面没有独立加载入口：${page}`);
  ok(!startup.has(page), `页面被提前放入首批依赖：${page}`);
}
ok(manifest[growthCalendar].dynamicImports?.includes(growthWeek), '日历整周概览缺少按需入口');
ok(!staticImports(growthCalendar, manifest).has(growthWeek), '单日视图提前加载了整周概览');
ok(manifest[playerPlans].dynamicImports?.includes(soulPlans), '御魂方案页签缺少按需入口');
ok(!staticImports(playerPlans, manifest).has(soulPlans), '队伍预设提前加载了御魂方案');
ok(manifest[workbench].dynamicImports?.includes(versionCalendar), '版本活动缺少按需入口');
/** calendarStyles 必须随版本活动加载，避免默认任务页提前下载。 */
const calendarStyles = manifest[versionCalendar].css ?? [];
ok(calendarStyles.length > 0, '版本活动的样式没有独立输出');
for (const key of staticImports(workbench, manifest)) {
  ok(
    key !== versionCalendar && !manifest[key].css?.some((file) => calendarStyles.includes(file)),
    '每日任务提前加载了版本活动的脚本或样式',
  );
}
/** 逐级式神资料必须全部离线打包，且不随计算页一次性载入。 */
const heroTables = Object.keys(manifest).filter((key) =>
  /^src\/features\/soul-calculator\/hero-panels\/data\/\d+-[01]\.json$/.test(key),
);
/** 预先汇总动态入口，避免逐份资料重复遍历整个发布清单。 */
const dynamicImports = new Set(
  Object.values(manifest).flatMap((entry) => entry.dynamicImports ?? []),
);
/** calculatorStatic 用于排除计算页启动时会一并加载的依赖。 */
const calculatorStatic = staticImports(pages[2], manifest);
ok(heroTables.length === 471, '逐级式神资料未完整打包');
ok(
  heroTables.every((key) => !calculatorStatic.has(key) && dynamicImports.has(key)),
  '等级表未按需加载',
);
/** loader 为实际构建的 GLTF 解析器，不按生成后的哈希文件名猜测。 */
const loader = Object.keys(manifest).find((key) => key.endsWith('/loaders/GLTFLoader.js'));
ok(loader && manifest[scene], '缺少三维场景或模型解析器');
ok(!startup.has(scene) && !startup.has(loader), '主窗口提前加载了三维引擎或模型解析器');
ok(!petStartup.has(scene), '桌宠界面提前静态加载了三维场景');
ok(!staticImports(scene, manifest).has(loader), '模型解析器仍与场景静态绑定');
ok(manifest[scene].dynamicImports?.includes(loader), '模型解析器没有独立动态入口');

/** bytes 读取实际离线文件大小；startupFiles 按文件路径去重，避免共享依赖重复统计。 */
const bytes = (key: string): number => statSync(join(dist, manifest[key].file)).size;
console.info(
  JSON.stringify({
    mainEntryBytes: bytes('index.html'),
    startupJsBytes: [...startupFiles].reduce(
      (total, file) => total + statSync(join(dist, file)).size,
      0,
    ),
    assetsPageBytes: bytes(pages[0]),
    multiPageBytes: bytes(pages[1]),
    growthCalendarBytes: bytes(growthCalendar),
    growthWeekBytes: bytes(growthWeek),
    soulPlansBytes: bytes(soulPlans),
    versionCalendarBytes: bytes(versionCalendar),
    noticeParserBytes: bytes(noticeParser),
    backgroundTitlesBytes: bytes(backgroundTitles),
    petPreviewBytes: bytes(petPreview),
    petSceneBytes: bytes(scene),
    modelParserBytes: bytes(loader),
    startupPageModules: pages.filter((page) => startup.has(page)).length,
    heroPanelTables: heroTables.length,
    heroPanelTablesBytes: heroTables.reduce((total, key) => total + bytes(key), 0),
  }),
);
