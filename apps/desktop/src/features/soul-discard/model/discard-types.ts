/** @file 定义博主方案资料、满级结构评分与整批复核的边界。 */
import type { SoulRecord } from '../../../shared/types/account-types';
import type { ShuUseScore } from './shu-types';

/** 博主方案来源平台。 */
export type CreatorPlatform = 'bilibili' | 'weibo' | 'douyin' | 'xiaohongshu';

/** 博主二维码的提取载体类型。 */
export type CreatorCaptureSource = 'image' | 'video-frame' | 'pinned-comment';

/** 方案必须区分用途、练度、来源及是否已经验证游戏导入。 */
export interface CreatorScheme {
  /** 稳定身份、作者与作者版本。 */
  id: string;
  author: string;
  version: string;
  /** 方案类别、练度与作者建议，不由程序推断练度。 */
  kind: 'discard' | 'enhance';
  tier: '通用' | '新手' | '中练度' | '中高练度' | '高练度';
  recommendation: string;
  /** 发布时间、核对日期和适用范围。 */
  published: string;
  checked: string;
  scope: string;
  /** 作者原文、原图或原视频帧来源；仅发布已取得完整配套二维码的资料。 */
  source: string;
  sourceImage: string;
  sourceImageSha256: string;
  image: string;
  /** 真实提取到的二维码载荷，不冒充游戏文字分享码。 */
  payload: string;
  note: string;
  /** 可选提取载体标签（图文原图 / 视频抽帧 / 置顶评论）。 */
  captureSource?: CreatorCaptureSource;
  /** 视频帧提取时对应的时间戳（如 `00:01`）。 */
  captureTimestamp?: string;
  /** 可选显式来源平台，缺省时从 `source` 链接自动推断。 */
  platform?: CreatorPlatform;
}

/** 结构评分用途保留不同属性组合，不合成不可解释的总分。 */
export interface ScorePurpose {
  /** 稳定编号、中文用途与原始副属性字段。 */
  id: string;
  name: string;
  keys: readonly string[];
}

/** 单件仅表示初筛；候选不等于可以无损自动弃置。 */
export interface DiscardRow {
  /** 真实库存实例与身份；缺失身份时使用不可选择的显示编号。 */
  soul: SoulRecord;
  uid: string;
  /** 本次分析中的可访问顺序，不展示游戏内部实例编号。 */
  order?: number;
  /** 同套装、星级、号位、精确主属性和固有属性的比较组。 */
  group: string | null;
  /** 评分、分类与可供人工理解的保护或待资料理由。 */
  scores: Readonly<Record<string, number>> | null;
  /** 未评分的具体原因；状态未知与结构评分未知分别表达。 */
  scoreIssue?: string | null;
  /** 当前套装、号位、主属性下的有效用途与独立保留线。 */
  uses?: readonly ShuUseScore[];
  status: 'protected' | 'needs-data' | 'candidate' | 'keep';
  reasons: string[];
}

/** 整批复核只针对已读取的预设原样保留和显式数量约束。 */
export interface DiscardBatchReview {
  /** 是否具备本页限定范围内的人工复核证据。 */
  ready: boolean;
  reasons: string[];
  /** 每个被清理比较组的剩余数量，以及原样保留的预设数量。 */
  remaining: { group: string; count: number }[];
  preservedPresets: number;
}
