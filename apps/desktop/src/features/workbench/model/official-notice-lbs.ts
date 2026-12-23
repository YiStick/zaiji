/** @file 独立于奖励筛选，从维护公告各编号段落提取 LBS / 现世鬼王 / 线下联动活动与地标。 */
import { parseDate, validDay } from '../../../shared/time/beijing-date';
import {
  MAX_LBS_EVENTS,
  MAX_LBS_LOCATIONS,
  MAX_REWARD_LENGTH,
  type OfficialLbsEvent,
} from './official-notice';

const HALF_YEAR_MS = 183 * 24 * 60 * 60 * 1000;
/** 明确 LBS / 现世鬼王强信号。 */
const STRONG_LBS_SIGNAL = /\bLBS\b|现世鬼王|现世妖约|LBS鬼王/i;
/** 线下漫展/联动/快闪/市集信号，需伴随明确地点线索避免误报普通游戏内活动。 */
const OFFLINE_EVENT_SIGNAL =
  /线下(?:联动|快闪|漫展|主题|活动|市集|打卡|体验|集市)|漫展|主题快闪|快闪店|主题市集/;
const LOCATION_LABEL =
  /^(?:※\s*)?(?:活动地点|开放地点|活动地址|鬼王地点|打卡地点|线下地点|地点|地址)(?:[：:]\s*(.*))?$/;
const TIME_LABEL = /^(?:※\s*)?(?:活动|开放|开启)?时间(?:[：:]|$|\s)/;
/** 非单点泛称地址过滤，归入 detail 提示而非可定位单点。 */
const GENERIC_LOCATION =
  /^(?:全国|各地|各大城市|各城市|指定|详见|请前往|前往|具体|附近|线上|游戏内|官方)|(?:指定门店|合作门店|主题门店|部分门店|全国门店|详见活动|活动页面|游戏内查看|敬请期待|线上线下)/;

function cleanLine(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

/** 按公告维护日推断缺少年份的公历日期键（跨年取最近一年）。 */
function resolveDay(
  yearText: string | undefined,
  month: number,
  day: number,
  ref: string,
): string | null {
  const baseYear = Number(yearText ?? ref.slice(0, 4));
  const suffix = `${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  const sameYear = `${baseYear}-${suffix}`;
  const diff = parseDate(sameYear).getTime() - parseDate(ref).getTime();
  let finalYear = baseYear;
  if (!yearText && diff > HALF_YEAR_MS) finalYear -= 1;
  if (!yearText && diff < -HALF_YEAR_MS) finalYear += 1;
  const candidate = `${finalYear}-${suffix}`;
  return validDay(candidate) ? candidate : null;
}

/** 从时间行提取起止日期（支持 X月X日-Y月Y日 / 至 / ~ / 同月简写 X月X日-Y日 / 单日）。 */
function extractDateRange(
  lines: readonly string[],
  maintenance: string,
): { start: string; end?: string } {
  const timeIdx = lines.findIndex((line) => TIME_LABEL.test(line));
  const text = timeIdx >= 0 ? lines.slice(timeIdx, timeIdx + 2).join(' ') : lines.join(' ');
  const fullMatches = Array.from(
    text.matchAll(/(?:(\d{4})\s*年\s*)?(\d{1,2})\s*月\s*(\d{1,2})\s*日/g),
  );
  if (fullMatches.length >= 2) {
    const start = resolveDay(
      fullMatches[0][1],
      Number(fullMatches[0][2]),
      Number(fullMatches[0][3]),
      maintenance,
    );
    const end = resolveDay(
      fullMatches[1][1],
      Number(fullMatches[1][2]),
      Number(fullMatches[1][3]),
      start ?? maintenance,
    );
    if (start && end && end >= start) return { start, end };
    if (start) return { start };
  }
  if (fullMatches.length === 1) {
    const first = fullMatches[0];
    const start = resolveDay(first[1], Number(first[2]), Number(first[3]), maintenance);
    const after = text.slice((first.index ?? 0) + first[0].length);
    const sameMonthEnd = after.match(/^\s*(?:\d{1,2}:\d{2}\s*)?[-–—~至到]\s*(\d{1,2})\s*日/);
    if (start && sameMonthEnd) {
      const end = resolveDay(start.slice(0, 4), Number(first[2]), Number(sameMonthEnd[1]), start);
      if (end && end >= start) return { start, end };
    }
    if (start) return { start };
  }
  return { start: maintenance };
}

/** 从段落提取地点标签后的原始文本与拆分后的可定位地标数组。 */
function extractLocationsAndDetail(lines: readonly string[]): {
  locations: string[];
  detail?: string;
} {
  const rawChunks: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const match = lines[i].match(LOCATION_LABEL);
    if (!match) continue;
    const inline = cleanLine(match[1] ?? '');
    if (inline) {
      rawChunks.push(inline);
    } else if (lines[i + 1] && !/^(?:※|\d{1,2}[.．、])/.test(lines[i + 1])) {
      rawChunks.push(cleanLine(lines[i + 1]));
    }
  }
  const detailText = cleanLine(rawChunks.join('；')).slice(0, MAX_REWARD_LENGTH);
  const locations: string[] = [];
  const seen = new Set<string>();
  for (const chunk of rawChunks) {
    const parts = chunk
      .replace(/[。！!]+$/g, '')
      .split(/[、，,；;／/|]/)
      .map((item) =>
        cleanLine(item.replace(/[（(][^）)]*[）)]/g, '').replace(/等(?:地|展馆|门店|区域)?$/g, '')),
      );
    for (const part of parts) {
      if (part.length < 2 || part.length > 40 || GENERIC_LOCATION.test(part) || seen.has(part))
        continue;
      seen.add(part);
      locations.push(part);
      if (locations.length >= MAX_LBS_LOCATIONS) break;
    }
  }
  return {
    locations,
    ...(detailText ? { detail: detailText } : {}),
  };
}

/** 解析单个编号段落，若包含 LBS/线下活动信号则返回结构化记录。@param lines 段落行。@param maintenance 维护日。@returns LBS 活动或 null。 */
export function extractLbsEvent(
  lines: readonly string[],
  maintenance: string,
): OfficialLbsEvent | null {
  const heading = lines[0]?.match(/^\d{1,2}[.．、]\s*(.+)$/)?.[1];
  if (!heading) return null;
  const fullText = lines.join(' ');
  const isStrong = STRONG_LBS_SIGNAL.test(fullText);
  const isOffline = OFFLINE_EVENT_SIGNAL.test(fullText);
  const { locations, detail } = extractLocationsAndDetail(lines);
  if (!isStrong && !(isOffline && (locations.length > 0 || detail))) return null;
  if (locations.length === 0 && !detail) return null;

  const title = cleanLine(heading.replace(/(?:活动)?(?:开启|上线|来袭)[！!。]?$/, '')).slice(
    0,
    MAX_REWARD_LENGTH,
  );
  if (!title) return null;
  const { start, end } = extractDateRange(lines, maintenance);
  return {
    title,
    start,
    ...(end ? { end } : {}),
    locations,
    ...(detail ? { detail } : {}),
  };
}

/** 扫描整篇维护公告的所有段落并提取去重后的 LBS 活动列表。@param paragraphs 段落文本行集合。@param maintenance 维护日。@returns LBS 活动数组。 */
export function extractLbsEvents(
  paragraphs: readonly (readonly string[])[],
  maintenance: string,
): OfficialLbsEvent[] {
  const result: OfficialLbsEvent[] = [];
  const seen = new Set<string>();
  for (const lines of paragraphs) {
    const event = extractLbsEvent(lines, maintenance);
    if (!event) continue;
    const key = `${event.title}|${event.start}`;
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(event);
    if (result.length >= MAX_LBS_EVENTS) break;
  }
  return result;
}
