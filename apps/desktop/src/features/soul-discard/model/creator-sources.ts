/** @file 为同版本作者内容选择已核对的平台入口，覆盖 B 站、微博、抖音与小红书四大平台。 */
import type { CreatorPlatform, CreatorScheme } from './discard-types';

/** 平台名称与链接只收录已核对的对应版本，不用无关主页冒充原文。 */
export interface CreatorSource {
  /** 平台标识。 */
  platform: CreatorPlatform;
  /** 链接显示文案。 */
  label: string;
  /** 明确内容地址。 */
  url: string;
}

/** 平台中文名称映射，供筛选条与卡片标签复用。 */
export const CREATOR_PLATFORM_LABELS: Readonly<Record<CreatorPlatform, string>> = {
  bilibili: 'B站',
  weibo: '微博',
  douyin: '抖音',
  xiaohongshu: '小红书',
};

/** 提取载体中文标签映射。 */
export const CREATOR_CAPTURE_LABELS: Readonly<
  Record<NonNullable<CreatorScheme['captureSource']>, string>
> = {
  image: '图文原图',
  'video-frame': '视频帧提取',
  'pinned-comment': '置顶评论',
};

/** 根据方案字段或原文 URL 推断主要来源平台。@param entry 方案资料。@returns 平台标识。 */
export function detectCreatorPlatform(entry: CreatorScheme): CreatorPlatform {
  if (entry.platform) return entry.platform;
  if (/bilibili\.com/i.test(entry.source)) return 'bilibili';
  if (/douyin\.com/i.test(entry.source)) return 'douyin';
  if (/xiaohongshu\.com|xhslink\.com/i.test(entry.source)) return 'xiaohongshu';
  return 'weibo';
}

/** 获取对应版本的公开入口。@param entry 方案资料。@returns 已核对链接数组。 */
export function creatorSources(entry: CreatorScheme): readonly CreatorSource[] {
  if (/^https:\/\/www\.bilibili\.com\/video\/BV[\da-zA-Z]+/i.test(entry.source))
    return [{ platform: 'bilibili', label: 'B站原文', url: entry.source }];
  if (/^https:\/\/(www\.)?douyin\.com\//i.test(entry.source))
    return [{ platform: 'douyin', label: '抖音原文', url: entry.source }];
  if (/^https:\/\/(www\.)?(xiaohongshu\.com|xhslink\.com)\//i.test(entry.source))
    return [{ platform: 'xiaohongshu', label: '小红书原文', url: entry.source }];
  const postId = /\/detail\/(\d+)\.html$/.exec(entry.source)?.[1];
  if (postId)
    return [{ platform: 'weibo', label: '微博原文', url: `https://weibo.com/detail/${postId}` }];
  if (/^https:\/\/weibo\.com\//i.test(entry.source))
    return [{ platform: 'weibo', label: '微博原文', url: entry.source }];
  return [];
}
