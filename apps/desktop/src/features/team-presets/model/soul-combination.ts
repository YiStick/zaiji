/** @file 按普通四件套与首领两件套归纳真实御魂搭配；单件固有属性仍在号位详情展示。 */
import soulCatalog from '../../../shared/catalog/data/soul-catalog.json';
import { suitDirections } from '../../../shared/catalog/soul-directions';
import type { SoulRecord } from '../../../shared/types/account-types';

/** 每类套装的已核实名称，助势及未知类型不能当成普通四件套。 */
const bossNames = new Set(suitDirections['首领御魂']);
const normalNames = new Set(
  Object.entries(suitDirections)
    .filter(([category]) => category !== '首领御魂' && category !== '助势御魂')
    .flatMap(([, names]) => names),
);
const knownNames: Readonly<Record<string, string>> = soulCatalog;

/** 套装概要只描述实际搭配，不建议或补造装备。 */
export interface SoulCombination {
  /** 已生效的主要套装或散件名称。 */
  readonly name: string;
  /** 4+2、散件或首领组合等结构说明。 */
  readonly pattern: string;
}

/** 同一种实际御魂的计数和类别。 */
interface SuitCount {
  /** 套装名称、实际件数及是否为已知首领类型。 */
  readonly name: string;
  readonly count: number;
  readonly boss: boolean;
}

/** 归纳套装组合。@param souls 已关联到预设的真实御魂。@returns 搭配名称与结构，不根据式神推测套装。 */
export function summarizeSoulCombination(souls: readonly SoulRecord[]): SoulCombination {
  if (souls.length === 0) return { name: '无御魂', pattern: '' };
  /** counts 按真实套装编号分组，名称优先使用已核对资料。 */
  const counts = new Map<string, SuitCount>();
  for (const soul of souls) {
    /** name、key、existing 是当前装备的套装识别和已有件数。 */
    const name = knownNames[String(soul.suitId)] ?? soul.name ?? '未知套装';
    const key = String(soul.suitId ?? name);
    const existing = counts.get(key);
    counts.set(key, { name, count: (existing?.count ?? 0) + 1, boss: bossNames.has(name) });
  }
  /** rows 按件数排序；未知套装只列出原名，不猜测套装效果。 */
  const rows = [...counts.values()].sort((left, right) => right.count - left.count);
  if (souls.length > 6) return { name: '御魂方案异常', pattern: '超过六个位置' };
  if (rows.some((row) => !row.boss && !normalNames.has(row.name))) {
    return { name: rows.map((row) => row.name).join(' · '), pattern: '套装类型未核实' };
  }
  /** main 为普通四件套；首领即使有四件也不视作普通四件套。 */
  const main = rows.find((row) => !row.boss && row.count >= 4);
  if (main) {
    if (main.count === 6) return { name: main.name, pattern: '同套4+2' };
    /** secondary 为四件套之外的完整两件套，普通和首领均可。 */
    const secondary = rows.find((row) => row !== main && row.count >= 2);
    if (secondary) return { name: `${main.name} · ${secondary.name}`, pattern: '4+2' };
    if (souls.length === 4) return { name: main.name, pattern: '4件套' };
    return { name: `${main.name} · 散件`, pattern: souls.length === 6 ? '4+2散件' : '4件套＋散件' };
  }
  /** bosses 只计每种首领的唯一两件套，不按相同首领件数重复触发。 */
  const bosses = rows.filter((row) => row.boss && row.count >= 2);
  if (bosses.length === 3)
    return { name: bosses.map((row) => row.name).join(' · '), pattern: '三套首领' };
  if (bosses.length > 0) {
    /** complete 表示只有这几种首领且每种恰好两件；剩余御魂保留为散件。 */
    const complete = bosses.length === rows.length && bosses.every((row) => row.count === 2);
    const name = bosses.map((row) => row.name).join(' · ');
    return {
      name: complete ? name : `${name} · 散件`,
      pattern: complete ? `首领${bosses.map(() => '2').join('+')}` : '首领套＋散件',
    };
  }
  /** 普通2+2+2没有四件套效果，作为散件组合保留结构说明。 */
  const threePairs = rows.length === 3 && rows.every((row) => row.count === 2);
  return { name: '散件', pattern: threePairs ? '2+2+2' : `${souls.length}件散件` };
}
