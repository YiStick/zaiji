/** @file 阵容推荐的离线资料、成员配装、阴阳师契灵与筛选契约，不包含账号读取或用户配置。 */
import type { LineupSummaryMember } from '../../../shared/types/lineup-types';

/** 分类沿用公开资料中的副本分组。 */
type RecommendationCategory =
  'souls' | 'pacts' | 'daily' | 'weekly' | 'guild-casual' | 'guild-ranked';

/** 一条已收录资料只声明原稿确有的内容；具体御魂和技能不从阵容码猜测。 */
interface LineupRecommendation {
  /** 稳定标识、标题和所属分类。 */
  readonly id: string;
  readonly title: string;
  readonly categoryId: RecommendationCategory;
  /** 原稿的一至六星难度，并非账号适配评分。 */
  readonly difficulty: number;
  /** 完整复制的游戏阵容码、原始成员构成与操作说明。 */
  readonly schemeCode: string;
  readonly composition: string;
  readonly notes: string;
  /** 原作者和资料整理者分别保留；null 表示原稿没有署名。 */
  readonly originalAuthor: string | null;
  readonly curator: string | null;
  /** 原作者视频或主页外链、整理者主页或合集视频外链；无已核实链接时为 null。 */
  readonly authorUrl?: string | null;
  readonly curatorUrl?: string | null;
}

/** 筛选只改变推荐资料视图，不写入本地用户配置。 */
interface RecommendationFilters {
  /** 用户关键词、分类及难度；空分类和零难度表示全部。 */
  readonly query: string;
  readonly category: RecommendationCategory | '';
  readonly difficulty: number;
}

/** 单个御魂套装的图鉴编号与展示名称。 */
interface RecommendationSoulSet {
  /** 御魂套装编号（如 300048 对应狂骨）；散件或未映射套装为 null。 */
  readonly id: string | null;
  /** 面向玩家展示的套装名称。 */
  readonly name: string;
}

/** 阴阳师位携带的契灵配置；未说明契灵的阵容该字段保持 null。 */
interface RecommendationHunling {
  /** 契灵编号（对应 /assets/hunlings/{id}-game.png），无编号时为 null。 */
  readonly id: string | null;
  /** 契灵名称（含多选表达如「月魔兔 / 镇墓兽」）。 */
  readonly name: string;
  /** 等级或术印补充说明，未注明时为 null。 */
  readonly detail: string | null;
}

/** 成员身份由原文和图鉴映射，未知位置不伪装为可任意替换。 */
interface RecommendationMember extends LineupSummaryMember {
  /** 阴阳师、系统式神、普通式神、任意位置和未注明位置。 */
  readonly role: 'onmyoji' | 'system' | 'shikigami' | 'flexible' | 'unknown';
  /** 原稿中的成员表达，保留替换项和数量范围。 */
  readonly originalName: string;
  /** 顶部显示的技能策略；未注明时按用户要求默认妖术。 */
  readonly action: string;
  /** 原稿明确注明的技能等级要求，缺失时保持未知。 */
  readonly skills: string | null;
  /** 式神位已核实的御魂套装列表；阴阳师位或未注明时为 null。 */
  readonly soulSets: readonly RecommendationSoulSet[] | null;
  /** 卡片紧凑展示的御魂组合文案（如「狂骨·歌伎」），未注明为 null。 */
  readonly soulText: string | null;
  /** 二四六号位主属性简写（如「攻攻爆」「防防防」），未注明为 null。 */
  readonly mainStats: string | null;
  /** 配速要求（如「>152」「无需出手」），未注明为 null。 */
  readonly speed: string | null;
  /** 完整面板、替代御魂与细节说明，供详情弹框展开展示；缺失为 null。 */
  readonly loadoutDetail: string | null;
  /** 阴阳师位契灵要求；非阴阳师位或无需契灵时严格为 null。 */
  readonly hunling: RecommendationHunling | null;
}

export type {
  RecommendationCategory,
  LineupRecommendation,
  RecommendationFilters,
  RecommendationSoulSet,
  RecommendationHunling,
  RecommendationMember,
};
