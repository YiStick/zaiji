/** @file CommandSearch 类型契约、多字段分组过滤算法与安全关键词高亮切片。 */

/** 单条可检索命令或导航目标项。 */
export interface CommandSearchItem {
  readonly id: string;
  readonly title: string;
  readonly subtitle?: string;
  readonly group?: string;
  readonly badge?: string;
  readonly keywords?: readonly string[];
}

/** 按分组与不区分大小写关键词过滤检索项。 */
export function filterCommandSearchItems(
  items: readonly CommandSearchItem[],
  query: string,
  activeGroup: string,
  maxResults = 40,
): CommandSearchItem[] {
  const q = query.trim().toLowerCase();
  const matched = items.filter((item) => {
    if (activeGroup !== "全部" && item.group !== activeGroup) return false;
    if (!q) return true;
    const haystacks = [
      item.title,
      item.subtitle ?? "",
      item.group ?? "",
      item.badge ?? "",
      ...(item.keywords ?? []),
    ];
    return haystacks.some((h) => h.toLowerCase().includes(q));
  });
  return matched.slice(0, Math.max(1, maxResults));
}

/** 切分命中关键词的文本片段以便安全渲染高亮标记（零正则注入风险）。 */
export function splitHighlightSegments(
  text: string,
  query: string,
): readonly { readonly text: string; readonly hit: boolean }[] {
  const q = query.trim();
  if (!q) return [{ text, hit: false }];
  const idx = text.toLowerCase().indexOf(q.toLowerCase());
  if (idx < 0) return [{ text, hit: false }];
  const out: { readonly text: string; readonly hit: boolean }[] = [];
  if (idx > 0) out.push({ text: text.slice(0, idx), hit: false });
  out.push({ text: text.slice(idx, idx + q.length), hit: true });
  if (idx + q.length < text.length) {
    out.push({ text: text.slice(idx + q.length), hit: false });
  }
  return out;
}
