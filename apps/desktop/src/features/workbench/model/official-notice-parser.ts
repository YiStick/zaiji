/** @file 从网易公告目录和正文中提取公告标题、维护日期与可核对期次的奖励说明。 */
import { parseDate, validDay } from '../../../shared/time/beijing-date';
import {
  isMaintenanceTitle,
  isOfficialNotice,
  MAX_REWARD_LENGTH,
  MAX_REWARD_LINES,
  officialNoticeUrl,
} from './official-notice';
import type {
  OfficialActivityExcerpt,
  OfficialNotice,
  OfficialNoticeEntry,
} from './official-notice';
import { extractLbsEvents } from './official-notice-lbs';

/** 月日缺少年份时按公告附近的自然日解释；跨年时取最近一年。 */
const HALF_YEAR_MS = 183 * 24 * 60 * 60 * 1000;
/** 保留明确的领取、兑换、概率和收益描述，忽略泛泛的活动介绍。 */
const REWARD_PHRASE =
  /(?:可|有机会)(?:额外|直接)?(?:获得|兑换|领取|获取|解锁|享受)|收益翻倍|掉落.{0,20}(?:自由选择|任选)/;

/** 在惰性模板内解析页面。@param html 通过原生命令下载的正文。@returns 不会插入页面的 HTML 树。 */
function inertDocument(html: string): DocumentFragment {
  /** template 不接入应用 DOM，仅用于读取官方页面结构。 */
  const template = document.createElement('template');
  template.innerHTML = html;
  return template.content;
}

/** 读取正文或属性中的标题。@param value 原始文本。@returns 合并多余空白后的标题。 */
function cleanText(value: string | null | undefined): string {
  return value?.replace(/\s+/g, ' ').trim() ?? '';
}

/** 找到最新一期正式服维护公告。@param html 官网公告目录。@returns 最新标题与链接；找不到时返回 null。 */
export function latestOfficialNotice(html: string): OfficialNoticeEntry | null {
  /** links 对应官网公告栏目首屏卡片。 */
  const links = inertDocument(html).querySelectorAll('#Jlist a.link[href]');
  /** latest 以发布日期比较；同日按官网排序保留第一项。 */
  let latest: OfficialNoticeEntry | null = null;
  for (const link of links) {
    /** title、source 为目录标题和通过校验的官网公告链接。 */
    const title = cleanText(
      link.getAttribute('title') ?? link.querySelector('.p-tit')?.textContent,
    );
    const source = officialNoticeUrl(link.getAttribute('href') ?? '');
    if (source && isMaintenanceTitle(title) && (!latest || source.published > latest.published))
      latest = { title, ...source };
  }
  return latest;
}

/** 提取文中第一处明确日历日期。@param text 日期原文。@param reference 公告附近的日期。@returns 校验过的日期键。 */
function mentionedDay(text: string, reference: string): string | null {
  /** parts 是可选年份、月份与日期；日期有效性另行校验。 */
  const parts = text.match(/(?:(\d{4})\s*年\s*)?(\d{1,2})\s*月\s*(\d{1,2})\s*日/);
  if (!parts) return null;
  /** year 和 suffix 分别代表待校验的年份及补齐零位后的月日。 */
  const year = Number(parts[1] ?? reference.slice(0, 4));
  const suffix = [parts[2].padStart(2, '0'), parts[3].padStart(2, '0')].join('-');
  /** sameYearDay 和 difference 只用于缺年份时处理 12 月与 1 月的相邻日程。 */
  const sameYearDay = [year, suffix].join('-');
  const difference = parseDate(sameYearDay).getTime() - parseDate(reference).getTime();
  /** finalYear 保留显式年份，否则取靠近本期维护日期的年份。 */
  let finalYear = year;
  if (!parts[1] && difference > HALF_YEAR_MS) finalYear -= 1;
  if (!parts[1] && difference < -HALF_YEAR_MS) finalYear += 1;
  /** day 不接受自动进位生成的日期。 */
  const day = [finalYear, suffix].join('-');
  return validDay(day) ? day : null;
}

/** 将正文段落按 br 拆出真实行。@param paragraph 维护公告中的段落。@returns 已去除多余空白的文本行。 */
function paragraphLines(paragraph: Element): string[] {
  /** content 只在副本上把换行标签变成文本分隔符。 */
  const content = paragraph.cloneNode(true) as Element;
  for (const lineBreak of content.querySelectorAll('br')) lineBreak.replaceWith('\n');
  return (content.textContent ?? '').split('\n').map(cleanText).filter(Boolean);
}

/** 提取标题的完整名称和明确的子标题。@param heading 编号之后的标题。@returns 可精确匹配活动的名称。 */
function activityNames(heading: string): string[] {
  /** title 去掉正文惯用的「开启」尾词；quoted 仅取得明确标注的专名。 */
  const title = heading.replace(/(?:活动)?(?:开启|上线)[！!。]?$/, '').trim();
  const quoted = Array.from(title.matchAll(/「([^」]+)」/g), (match) => match[1]);
  return Array.from(
    new Set([title, ...quoted, ...title.split(/[，,·]/)].map(cleanText).filter(Boolean)),
  )
    .filter((name) => name.length <= MAX_REWARD_LENGTH)
    .slice(0, 8);
}

/** 从单节内容取出有日期和证据的奖励。@param lines 段落文本行。@param maintenance 公告维护日。@returns 可确定到期次的摘录。 */
function activityExcerpt(
  lines: readonly string[],
  maintenance: string,
): OfficialActivityExcerpt | null {
  /** heading 来自编号开头的一节；timeLine 只接受明确的活动时间标签。 */
  const heading = lines[0]?.match(/^\d{1,2}[.．、]\s*(.+)$/)?.[1];
  const timeLine = lines.findIndex((line) => /^(?:※\s*)?活动时间(?:[：:]|$|\s)/.test(line));
  if (!heading || timeLine < 0) return null;
  /** start 优先读取时间标签同行，其次读取紧跟标签的日期行。 */
  const start = mentionedDay(lines.slice(timeLine, timeLine + 2).join(' '), maintenance);
  /** rewards 保留完整条件，超过显示长度的句子留给原文。 */
  const rewards = Array.from(
    new Set(lines.filter((line) => line.length <= MAX_REWARD_LENGTH && REWARD_PHRASE.test(line))),
  ).slice(0, MAX_REWARD_LINES);
  if (!start || rewards.length === 0) return null;
  /** names 必须至少有一个可与活动名称精确比对的名称。 */
  const names = activityNames(heading);
  return names.length > 0 ? { names, start, rewards } : null;
}

/** 解析一篇详情。@param html 官方正文。@param entry 官网目录链接、标题和发布日期。@returns 完整核对后的公告。 */
export function parseOfficialNotice(
  html: string,
  entry: OfficialNoticeEntry,
): OfficialNotice | null {
  /** content、article 是从详情页取得的标题和正文区域；目录与详情必须指向同一篇。 */
  const content = inertDocument(html);
  const article = content.querySelector('.artText');
  if (
    !article ||
    cleanText(content.querySelector('h1')?.textContent) !== entry.title ||
    cleanText(content.querySelector('.artDate')?.textContent) !== entry.published
  )
    return null;
  /** maintenance 来自标题或正文开头的维护时间，可识别官网提前一天发布。 */
  const maintenance =
    mentionedDay(entry.title, entry.published) ??
    mentionedDay(article.querySelector('p')?.textContent ?? '', entry.published);
  if (!maintenance) return null;
  /** paragraphs 统一拆行，同时服务奖励活动提取与独立 LBS 线下活动识别。 */
  const paragraphs = Array.from(article.querySelectorAll('p'), paragraphLines);
  const activities = paragraphs
    .map((lines) => activityExcerpt(lines, maintenance))
    .filter((item): item is OfficialActivityExcerpt => item !== null);
  const lbsEvents = extractLbsEvents(paragraphs, maintenance);
  /** notice 通过与本地缓存相同的协议校验才交付；无 LBS 时不附加空字段以保持旧契约一致。 */
  const notice = {
    ...entry,
    maintenance,
    activities,
    ...(lbsEvents.length > 0 ? { lbsEvents } : {}),
  };
  return isOfficialNotice(notice) ? notice : null;
}
