/** @file 验证 @zaiji/game-assets 目录校验分支、资产根目录三路回退与 Vite 插件契约。 */
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  getShikigamiThemeById,
  validateShikigamiThemes,
} from "../src/catalog/shikigami-recipes.ts";
import {
  getSoulSuitMeta,
  isSixPieceEligibleSuit,
  parseSoulSuits,
} from "../src/catalog/soul-suits-catalog.ts";
import { AWAKENING_MATERIALS, resolveGameAssetUrl } from "../src/index.ts";
import {
  buildHeroSkillShardIndex,
  gameAssetsVitePlugin,
  listAssetFamilies,
  resolveGameAssetsRoot,
  sha256Buffer,
} from "../src/vite/index.ts";

describe("@zaiji/game-assets 目录校验与 Vite 构建插件全分支", () => {
  it("校验 URL 尾部斜杠剥离、式神配方异常分支与御魂目录异常分支", () => {
    expect(resolveGameAssetUrl("souls", "300010.png", "/assets/")).toBe(
      "/assets/souls/300010.png",
    );
    expect(getShikigamiThemeById("non-existent")).toBeUndefined();
    expect(getSoulSuitMeta("non-existent")).toBeUndefined();
    expect(isSixPieceEligibleSuit("non-existent")).toBe(false);

    expect(() => validateShikigamiThemes("not-array")).toThrow(
      "shikigami-themes.json 必须为数组",
    );
    expect(() => validateShikigamiThemes([null])).toThrow("不是对象");
    expect(() =>
      validateShikigamiThemes([
        {
          id: "x",
          name: "测试",
          seeds: {
            primary: "#112233",
            secondary: "#223344",
            accent: "#334455",
            paper: "#f8f8f8",
          },
        },
      ]),
    ).toThrow("缺少必要字段");

    expect(() => parseSoulSuits({})).toThrow("soul-suits.json 必须为数组");
    expect(() => parseSoulSuits([[]])).toThrow("格式无效");
    expect(() =>
      parseSoulSuits([{ id: "1", name: "a", direction: "b", kind: "bad" }]),
    ).toThrow("字段缺失");
    const valid = parseSoulSuits([
      {
        id: "999",
        name: "测试助势",
        direction: "速度套",
        kind: "assist",
        sixPieceEligible: true,
        sixPieceFocus: "速度加成",
      },
    ]);
    expect(valid[0]?.sixPieceFocus).toBe("速度加成");

    expect(AWAKENING_MATERIALS).toHaveLength(12);
    const repoRoot = resolve(import.meta.dirname, "../../..");
    for (const item of AWAKENING_MATERIALS) {
      const bytes = readFileSync(
        join(repoRoot, "apps/desktop/public/assets/resources", item.file),
      );
      expect(bytes.subarray(0, 8)).toEqual(
        Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
      );
      expect(sha256Buffer(bytes)).toBe(item.sha256);
    }
  });

  it("覆盖资产目录三分支、隐藏目录过滤、插件钩子与技能分片异常分支", () => {
    const tempRoot = mkdtempSync(join(tmpdir(), "zaiji-ga-"));
    try {
      expect(sha256Buffer(new Uint8Array([1, 2, 3]))).toHaveLength(64);
      expect(listAssetFamilies(join(tempRoot, "missing"))).toEqual([]);

      const fallback = resolveGameAssetsRoot(tempRoot);
      expect(fallback.mode).toBe("package-assets");
      expect(fallback.families).toEqual([]);

      const legacyDir = join(tempRoot, "apps/desktop/public/assets");
      mkdirSync(join(legacyDir, "souls"), { recursive: true });
      mkdirSync(join(legacyDir, ".hidden"), { recursive: true });
      writeFileSync(join(legacyDir, "note.md"), "ok");
      const bridge = resolveGameAssetsRoot(tempRoot);
      expect(bridge.mode).toBe("legacy-public-bridge");
      expect(bridge.families).toEqual(["souls"]);

      const pkgDir = join(tempRoot, "packages/game-assets/assets");
      for (const fam of ["a", "b", "c", "d", "e"]) {
        mkdirSync(join(pkgDir, fam), { recursive: true });
      }
      const pkgResolved = resolveGameAssetsRoot(tempRoot);
      expect(pkgResolved.mode).toBe("package-assets");
      expect(pkgResolved.families).toHaveLength(5);

      const pluginAuto = gameAssetsVitePlugin();
      const cfgHook = pluginAuto.configResolved as (c: {
        root: string;
      }) => void;
      cfgHook({ root: join(tempRoot, "apps/desktop") });
      const resolveHook = pluginAuto.resolveId as (id: string) => string | null;
      const loadHook = pluginAuto.load as (id: string) => string | null;
      expect(resolveHook("other")).toBeNull();
      const resolvedId = resolveHook("virtual:zaiji-game-assets-meta");
      expect(resolvedId).toBe("\0virtual:zaiji-game-assets-meta");
      expect(loadHook("other")).toBeNull();
      expect(loadHook(resolvedId!)).toContain("package-assets");

      const pluginExplicit = gameAssetsVitePlugin({ workspaceRoot: "" });
      const loadExplicit = pluginExplicit.load as (id: string) => string | null;
      expect(loadExplicit(resolvedId!)).toContain("gameAssetsRuntimeMeta");

      const shardDir = join(tempRoot, "shards-bad-array");
      mkdirSync(shardDir, { recursive: true });
      writeFileSync(join(shardDir, "skills-01.json"), '{"not":"array"}');
      expect(() => buildHeroSkillShardIndex(shardDir)).toThrow("必须是数组");

      const shardBadId = join(tempRoot, "shards-bad-id");
      mkdirSync(shardBadId, { recursive: true });
      writeFileSync(
        join(shardBadId, "skills-01.json"),
        JSON.stringify([{ heroId: "abc" }]),
      );
      expect(() => buildHeroSkillShardIndex(shardBadId)).toThrow(
        "缺少有效式神编号",
      );

      const shardNumId = join(tempRoot, "shards-num");
      mkdirSync(shardNumId, { recursive: true });
      writeFileSync(
        join(shardNumId, "skills-01.json"),
        JSON.stringify([{ heroId: 330 }, { heroId: "330" }]),
      );
      expect(buildHeroSkillShardIndex(shardNumId)).toEqual({
        "330": ["./data/skill-details/skills-01.json"],
      });
    } finally {
      rmSync(tempRoot, { recursive: true, force: true });
    }
  });
});
