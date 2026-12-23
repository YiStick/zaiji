/** @file 预览站基础文件扫描、静态清单校验、觉醒材料与御魂目录加载辅助。 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import {
  COLLECTION_ENTRIES,
  DARUMA_ENTRIES,
  FENGMO_ENTRIES,
  ROLE_ENTRIES,
} from "./catalog-plugin-fengmo.ts";
import {
  DUEL_RANK_ENTRIES,
  HUNLING_ENTRIES,
  REALM_CARD_ENTRIES,
  RESOURCE_ENTRIES,
  type PlaygroundCatalogItem,
} from "./catalog-plugin-static.ts";

interface AwakeningRow {
  readonly id: string;
  readonly name: string;
  readonly element: string;
  readonly tier: string;
  readonly file: string;
}

interface SoulSuitRow {
  readonly id: string;
  readonly name: string;
  readonly direction: string;
}

const SOUL_DIR_ORDER = [
  "暴击套",
  "攻击套",
  "生命套",
  "防御套",
  "命中套",
  "抵抗套",
  "暴击伤害",
  "首领御魂",
  "助势御魂",
];

/** 读取目录下全部 JSON 分片并按文件名排序。 */
export function readJsonDir<T>(dir: string): T[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .sort()
    .map((f) => JSON.parse(readFileSync(join(dir, f), "utf8")) as T);
}

/** 扫描公共资产子目录下的 PNG/WebP 文件名列表。 */
export function listImageFiles(publicAssets: string, sub: string): string[] {
  const dir = join(publicAssets, sub);
  return existsSync(dir)
    ? readdirSync(dir)
        .filter((f) => /\.(png|webp)$/i.test(f))
        .sort()
    : [];
}

/** 加载 12 枚觉醒材料原图清单（逐项核验磁盘文件存在）。 */
export function loadAwakeningItems(
  repoRoot: string,
  publicAssets: string,
): PlaygroundCatalogItem[] {
  const jsonPath = resolve(
    repoRoot,
    "packages/game-assets/data/awakening-materials.json",
  );
  if (!existsSync(jsonPath)) return [];
  const rows = JSON.parse(readFileSync(jsonPath, "utf8")) as AwakeningRow[];
  return rows
    .filter((r) => existsSync(join(publicAssets, "resources", r.file)))
    .map((r) => ({
      id: r.id,
      name: r.name,
      meta: `${r.element} · ${r.id}`,
      src: `/assets/resources/${r.file}`,
      sub: r.element,
    }));
}

/** 加载 78 套御魂与 6 个位置槽位框（共 84 枚）。 */
export function loadSoulItems(
  repoRoot: string,
  publicAssets: string,
): PlaygroundCatalogItem[] {
  const jsonPath = resolve(
    repoRoot,
    "packages/game-assets/data/soul-suits.json",
  );
  const rows = existsSync(jsonPath)
    ? (JSON.parse(readFileSync(jsonPath, "utf8")) as SoulSuitRow[])
    : [];
  const items: PlaygroundCatalogItem[] = rows
    .filter((s) => existsSync(join(publicAssets, "souls", `${s.id}.png`)))
    .sort((a, b) => {
      const da = SOUL_DIR_ORDER.indexOf(a.direction);
      const db = SOUL_DIR_ORDER.indexOf(b.direction);
      return (
        (da === -1 ? 99 : da) - (db === -1 ? 99 : db) ||
        Number(a.id) - Number(b.id)
      );
    })
    .map((s) => ({
      id: s.id,
      name: s.name,
      meta: `${s.direction} · ${s.id}`,
      src: `/assets/souls/${s.id}.png`,
      sub: s.direction,
    }));
  const posLabels = [
    "一号位槽框",
    "二号位槽框",
    "三号位槽框",
    "四号位槽框",
    "五号位槽框",
    "六号位槽框",
  ];
  for (let p = 1; p <= 6; p += 1) {
    if (existsSync(join(publicAssets, "souls", `frame-${p}.png`))) {
      items.push({
        id: `frame-${p}`,
        name: posLabels[p - 1] ?? `${p}号位槽框`,
        meta: `位置槽位框 · frame-${p}`,
        src: `/assets/souls/frame-${p}.png`,
        sub: "位置槽位框",
      });
    }
  }
  return items;
}

/** 校验并加载 8 类静态核实原图清单（资源、结界卡、斗技、契灵、逢魔、主角、达摩与图鉴标）。 */
export function loadStaticAssetBuckets(publicAssets: string) {
  const has = (rel: string) => existsSync(join(publicAssets, rel));
  const mapPair = (
    dir: string,
    entries: readonly (readonly [string, string])[],
    idPrefix = "",
  ): PlaygroundCatalogItem[] =>
    entries
      .filter(([f]) => has(`${dir}/${f}`))
      .map(([f, name]) => ({
        id: `${idPrefix}${f}`,
        name,
        meta: f,
        src: `/assets/${dir}/${f}`,
      }));

  return {
    resItems: mapPair("resources", RESOURCE_ENTRIES),
    realmItems: REALM_CARD_ENTRIES.filter(([f]) => has(`realm-cards/${f}`)).map(
      ([f, name, meta, sub]) => ({
        id: f,
        name,
        meta,
        src: `/assets/realm-cards/${f}`,
        sub,
      }),
    ),
    duelItems: mapPair("duel-ranks", DUEL_RANK_ENTRIES),
    hunlingItems: mapPair("hunlings", HUNLING_ENTRIES),
    fengmoItems: FENGMO_ENTRIES.filter(([rel]) => has(rel)).map(
      ([rel, name, meta, sub]) => ({
        id: rel,
        name,
        meta,
        src: `/assets/${rel}`,
        sub,
      }),
    ),
    roleItems: mapPair("roles", ROLE_ENTRIES),
    darumaItems: mapPair("shikigami", DARUMA_ENTRIES, "daruma-"),
    collectionItems: COLLECTION_ENTRIES.filter(([f]) => has(`badges/${f}`)).map(
      ([f, name, meta]) => ({ id: f, name, meta, src: `/assets/badges/${f}` }),
    ),
  };
}
