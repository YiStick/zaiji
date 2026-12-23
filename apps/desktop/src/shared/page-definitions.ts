/** @file 统一功能页的稳定名称、用途说明和布局类型，导航与页面复用同一份资料。 */

/** 页面布局只表达信息密度，三种主题共用相同结构。 */
type PageVariant = 'standard' | 'workspace' | 'intro';

/** 页面展示契约，不依赖应用导航、账号状态或原生命令。 */
interface PageDefinition {
  /** 与导航一致的稳定功能名称。 */
  readonly title: string;
  /** 描述本页用途，不包含随运行变化的进度或账号状态。 */
  readonly description: string;
  /** 标准、操作台或引导布局。 */
  readonly variant: PageVariant;
}

/** 所有可导航页面的文字与布局；未完成的功能只说明规划范围。 */
export const pageDefinitions = {
  workbench: {
    title: '工作台',
    description: '查看任务、版本活动与寄养累计。',
    variant: 'standard',
  },
  growth: { title: '养成规划', description: '整理式神培养目标与资源计划。', variant: 'standard' },
  'growth-calendar': {
    title: '御魂日历',
    description: '查看本周御魂掉落，安排副本刷取。',
    variant: 'standard',
  },
  'realm-card-synthesis': {
    title: '结界卡合成',
    description: '按角色库存安排合成，试算太鼓和斗鱼的留用范围。',
    variant: 'workspace',
  },
  'shikigami-recommendations': {
    title: '式神推荐',
    description: '基于推荐阵容使用率与技能门槛整理养成优先级，结合账号对比当前练度。',
    variant: 'standard',
  },
  reading: {
    title: '数据档案',
    description: '查看角色资产与本机历史记录。',
    variant: 'workspace',
  },
  windows: { title: '多开窗口', description: '管理游戏窗口的启动与排列。', variant: 'workspace' },
  analysis: {
    title: '数据分析',
    description: '查看游戏资产与玩家方案，或使用御魂相关工具。',
    variant: 'standard',
  },
  lineups: {
    title: '阵容管理',
    description: '选择阵容推荐、阵容配置或博主推荐。',
    variant: 'standard',
  },
  tools: { title: '工具箱', description: '选择题库查询等游戏辅助工具。', variant: 'standard' },
  'desktop-pet': {
    title: '桌崽',
    description: '选择式神形象，开启桌面陪伴。形象和开关会保存在本机。',
    variant: 'standard',
  },
  settings: { title: '设置', description: '调整主题配色与本地存储。', variant: 'standard' },
  help: { title: '帮助', description: '查看使用说明与问题反馈入口。', variant: 'standard' },
  'game-assets': {
    title: '游戏资产',
    description: '查看当前角色的式神、御魂与资源。',
    variant: 'standard',
  },
  'soul-calculator': {
    title: '御魂计算',
    description: '从当前角色的御魂库存中查找配装。',
    variant: 'workspace',
  },
  'team-presets': {
    title: '玩家方案',
    description: '查看当前角色在游戏内保存的队伍预设与御魂方案。',
    variant: 'standard',
  },
  'soul-analysis': {
    title: '御魂分析',
    description: '分析账号一速极限、PVE 输出与辅助达标及分套装御魂雷达。',
    variant: 'standard',
  },
  'soul-discard': {
    title: '御魂整理',
    description: '按角色复核满级御魂，分类查看博主弃置码与强化码。',
    variant: 'standard',
  },
  fengmo: {
    title: '逢魔答题',
    description: '输入题目或答案关键词，查询本地题库。',
    variant: 'standard',
  },
  'virtual-location': {
    title: '虚拟定位',
    description:
      '仅作用于所选游戏窗口，可随时还原；关闭页面后继续生效，游戏退出后结束，游戏重新获取位置或切换角色后需重新应用或重启窗口。',
    variant: 'workspace',
  },
  'lineup-recommendations': {
    title: '阵容推荐',
    description: '按使用场景整理阵容推荐与搭配思路。',
    variant: 'standard',
  },
  'lineup-configurations': {
    title: '阵容配置',
    description:
      '编排 5 式神与阴阳师契灵、配速轴与行动流程，支持游戏阵容二维码与文字码读写、御魂计算联动与一图流导出。',
    variant: 'workspace',
  },
  'creator-recommendations': {
    title: '博主推荐',
    description: '聚合近两年持续活跃的 PVE、斗技与道馆攻略博主，支持直达已核实主页或站内检索。',
    variant: 'standard',
  },
} as const satisfies Record<string, PageDefinition>;

export type { PageDefinition, PageVariant };
