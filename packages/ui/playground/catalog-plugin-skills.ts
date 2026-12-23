/** @file 预览站式神、式神技能与阴阳师主角技能分片加载器。 */
import { existsSync } from "node:fs";
import { join } from "node:path";
import type { PlaygroundCatalogItem } from "./catalog-plugin-static.ts";

interface ShikiRow {
  readonly name: string;
  readonly avatar?: string;
  readonly rarity?: string;
}

interface SkillRow {
  readonly id?: string | number;
  readonly heroId: string | number;
  readonly name: string;
  readonly icon?: string;
  readonly levels?: readonly { readonly description?: string }[];
}

const RARITY_ORDER = ["UR", "SP", "SSR", "SR", "R", "N", "呱", "素材"];
const ROLE_LABELS: Readonly<Record<string, string>> = {
  "10": "晴明",
  "11": "神乐",
  "13": "源博雅",
  "12": "八百比丘尼",
  "15": "源赖光",
  "16": "藤原道长",
};
const ROLE_ORDER = ["10", "11", "13", "12", "15", "16"];

/** 返回品级排序权重（未知品级置后）。 */
function rarityRank(rarity: string): number {
  const idx = RARITY_ORDER.indexOf(rarity);
  return idx === -1 ? 99 : idx;
}

/**
 * 加载全部式神（282 枚）、式神技能（803 枚）与阴阳师主角技能（47 枚）。
 * @param publicAssets 公共静态资产根路径。
 * @param catalogData 离线目录数据根路径。
 * @param readJsonDir 目录 JSON 分片读取器。
 * @returns 式神、式神技能与主角技能三组资产列表。
 */
export function loadHeroAndSkillCollections(
  publicAssets: string,
  catalogData: string,
  readJsonDir: <T>(dir: string) => T[],
): {
  readonly shikiItems: readonly PlaygroundCatalogItem[];
  readonly shikiSkillItems: readonly PlaygroundCatalogItem[];
  readonly roleSkillItems: readonly PlaygroundCatalogItem[];
} {
  const shikiMap: Record<string, ShikiRow> = {};
  for (const shard of readJsonDir<Record<string, ShikiRow>>(
    join(catalogData, "shikigami-catalog"),
  )) {
    Object.assign(shikiMap, shard);
  }
  const hasPublic = (src: string) =>
    existsSync(join(publicAssets, src.replace(/^\/?assets\//, "")));

  const shikiItems: PlaygroundCatalogItem[] = Object.entries(shikiMap)
    .map(([hid, info]) => ({
      id: hid,
      name: info.name,
      rarity: info.rarity || "其他",
      src: info.avatar || `/assets/shikigami/${hid}.png`,
    }))
    .filter((x) => hasPublic(x.src))
    .sort(
      (a, b) =>
        rarityRank(a.rarity) - rarityRank(b.rarity) ||
        Number(b.id) - Number(a.id),
    )
    .map((x) => ({
      id: x.id,
      name: x.name,
      meta: `${x.rarity} · ${x.id}`,
      src: x.src,
      sub: x.rarity,
    }));

  const seenSkill = new Set<string>();
  const shikiSkillRows: {
    hid: string;
    sid: string;
    rarity: string;
    item: PlaygroundCatalogItem;
  }[] = [];
  for (const shard of readJsonDir<unknown>(
    join(catalogData, "skill-details"),
  )) {
    const arr = Array.isArray(shard)
      ? (shard as SkillRow[])
      : Object.values(shard as Record<string, SkillRow[]>).flat();
    for (const s of arr) {
      if (!s || typeof s !== "object" || !s.icon || !hasPublic(s.icon))
        continue;
      const hid = String(s.heroId);
      const key = `${hid}|${s.name}|${s.icon}`;
      if (seenSkill.has(key)) continue;
      seenSkill.add(key);
      const hero = shikiMap[hid];
      const rarity = hero?.rarity || "其他";
      shikiSkillRows.push({
        hid,
        sid: String(s.id ?? ""),
        rarity,
        item: {
          id: `${hid}-${String(s.id ?? s.name)}`,
          name: s.name,
          meta: `${rarity} · ${hero?.name ?? `式神#${hid}`}`,
          src: s.icon.startsWith("/") ? s.icon : `/${s.icon}`,
          sub: rarity,
        },
      });
    }
  }
  if (existsSync(join(publicAssets, "skills/game-ur-link.png"))) {
    const urLinks = [
      ["593", "追猎新章(联结技)"],
      ["611", "羽影相合(联结技)"],
    ] as const;
    for (const [hid, sname] of urLinks) {
      const hero = shikiMap[hid];
      if (!hero) continue;
      const rarity = hero.rarity || "UR";
      shikiSkillRows.push({
        hid,
        sid: `ur-link-${hid}`,
        rarity,
        item: {
          id: `ur-link-${hid}`,
          name: sname,
          meta: `${rarity} · ${hero.name}`,
          src: "/assets/skills/game-ur-link.png",
          sub: rarity,
        },
      });
    }
  }
  shikiSkillRows.sort(
    (a, b) =>
      rarityRank(a.rarity) - rarityRank(b.rarity) ||
      Number(b.hid) - Number(a.hid) ||
      a.sid.localeCompare(b.sid),
  );

  const roleRaw = readJsonDir<SkillRow[]>(
    join(catalogData, "role-skill-details"),
  ).flat();
  const bikuniIdx = new Map<string, number>();
  const roleSkillItems = roleRaw
    .filter((s) => Boolean(s.icon) && hasPublic(s.icon ?? ""))
    .sort(
      (a, b) =>
        ROLE_ORDER.indexOf(String(a.heroId)) -
          ROLE_ORDER.indexOf(String(b.heroId)) ||
        Number(a.id ?? 0) - Number(b.id ?? 0),
    )
    .map((s) => {
      const rid = String(s.heroId);
      const roleName = ROLE_LABELS[rid] ?? rid;
      let name = s.name;
      if (rid === "12" && name === "占卜之印") {
        const desc = s.levels?.[0]?.description ?? "";
        if (desc.includes("复活")) name = "占卜之印·复活";
        else if (desc.includes("反弹")) name = "占卜之印·反弹";
        else if (desc.includes("恢复") || desc.includes("治疗"))
          name = "占卜之印·治愈";
        else {
          const next = (bikuniIdx.get(name) ?? 0) + 1;
          bikuniIdx.set(name, next);
          name = `占卜之印·${next}`;
        }
      }
      const icon = s.icon ?? "";
      return {
        id: `${rid}-${String(s.id ?? name)}`,
        name,
        meta: roleName,
        src: icon.startsWith("/") ? icon : `/${icon}`,
        sub: roleName,
      };
    });

  return {
    shikiItems,
    shikiSkillItems: shikiSkillRows.map((r) => r.item),
    roleSkillItems,
  };
}
