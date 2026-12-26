/** @file 验证 @zaiji/asset-extractor CLI 子命令、快照保护、嵌套资产审计与差集变更分支。 */
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  auditConsolidatedAssets,
  executeSnapshotDiffCommand,
  parseExtractorCliArgs,
  readSnapshotFile,
  runExtractorCli,
} from "../src/cli/index.ts";
import { diffSnapshotEntries } from "../src/shared-schema/extractor-types.ts";

describe("@zaiji/asset-extractor CLI 与快照差集分支", () => {
  it("覆盖 CLI 模式路由、快照防空覆盖保护、损坏快照容错与差集变更分支", () => {
    const tmp = mkdtempSync(join(tmpdir(), "zaiji-cli-"));
    try {
      const missingReport = auditConsolidatedAssets(join(tmp, "not-exists"));
      expect(missingReport.verifiedFamilies).toEqual([]);
      expect(missingReport.totalAssetFiles).toBe(0);

      const assetsDir = join(tmp, "assets");
      mkdirSync(join(assetsDir, "souls", "sub"), { recursive: true });
      writeFileSync(join(assetsDir, "souls", "300010.png"), "x");
      writeFileSync(join(assetsDir, "souls", "sub", "note.txt"), "y");
      writeFileSync(join(assetsDir, "root-readme.md"), "z");

      const cacheDir = join(tmp, "cache");
      const parsed = parseExtractorCliArgs([
        "extract",
        "--game-dir",
        assetsDir,
        "--cache-dir",
        cacheDir,
        "--unknown",
      ]);
      expect(parsed.mode).toBe("extract");
      expect(parsed.gameDir).toBe(assetsDir);

      const logs: string[] = [];
      expect(runExtractorCli(["help"], (l) => logs.push(l))).toBe(0);
      expect(
        runExtractorCli(["audit", "--game-dir", assetsDir], (l) =>
          logs.push(l),
        ),
      ).toBe(0);
      expect(runExtractorCli(["audit"], (l) => logs.push(l))).toBe(0);
      expect(
        runExtractorCli(["convert-3d", "--cache-dir", cacheDir], (l) =>
          logs.push(l),
        ),
      ).toBe(2);
      expect(logs).toHaveLength(4);
      expect(logs[1]).toContain('"verifiedFamilies":["souls"]');
      expect(logs[3]).toContain('"code":"PIPELINE_ACTION_NOT_READY"');
      expect(existsSync(join(cacheDir, "index-snapshot.json"))).toBe(false);

      const badCache = join(tmp, "bad-cache");
      mkdirSync(badCache, { recursive: true });
      const snapFile = join(badCache, "index-snapshot.json");
      writeFileSync(snapFile, "{not-valid-json", "utf8");
      expect(readSnapshotFile(snapFile)).toEqual([]);

      writeFileSync(
        snapFile,
        JSON.stringify([
          null,
          { keyHash: "", rawSize: 1, sha256: "1".repeat(64) },
          { keyHash: "ok_meta", rawSize: 8, sha256: "meta:deadbeef:8:8" },
        ]),
        "utf8",
      );
      expect(readSnapshotFile(snapFile)).toHaveLength(1);

      const diffRes = executeSnapshotDiffCommand(badCache, [
        { keyHash: "h1", rawSize: 12, sha256: "1".repeat(64) },
      ]);
      expect(diffRes.added).toHaveLength(1);
      expect(() => executeSnapshotDiffCommand(badCache, [])).toThrow(
        "拒绝以空条目列表覆盖非空历史索引快照",
      );

      // 无 .npk 目录执行 diff 绝不覆盖已有非空 index-snapshot.json
      const beforeText = readFileSync(snapFile, "utf8");
      expect(
        runExtractorCli(
          ["diff", "--game-dir", assetsDir, "--cache-dir", badCache],
          (l) => logs.push(l),
        ),
      ).toBe(1);
      expect(
        runExtractorCli(
          ["diff", "--game-dir", join(tmp, "missing"), "--cache-dir", badCache],
          (l) => logs.push(l),
        ),
      ).toBe(1);
      expect(readFileSync(snapFile, "utf8")).toBe(beforeText);

      const changed = diffSnapshotEntries(
        [
          { keyHash: "h1", rawSize: 12, sha256: "1".repeat(64) },
          { keyHash: "h2", rawSize: 20, sha256: "2".repeat(64) },
        ],
        [
          { keyHash: "h1", rawSize: 12, sha256: "9".repeat(64) },
          { keyHash: "h2", rawSize: 99, sha256: "2".repeat(64) },
        ],
      );
      expect(changed.changed).toHaveLength(2);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });
});
