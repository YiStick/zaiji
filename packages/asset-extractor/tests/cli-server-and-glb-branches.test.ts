/** @file 验证 @zaiji/asset-extractor CLI 子命令、嵌套资产审计与差集变更分支。 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  auditConsolidatedAssets,
  executeSnapshotDiffCommand,
  parseExtractorCliArgs,
  runExtractorCli,
} from "../src/cli/index.ts";
import { diffSnapshotEntries } from "../src/shared-schema/extractor-types.ts";

describe("@zaiji/asset-extractor CLI 与快照差集分支", () => {
  it("覆盖 CLI 三模式路由、嵌套资产审计、非数组旧快照与差集变更分支", () => {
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

      const parsed = parseExtractorCliArgs([
        "extract",
        "--game-dir",
        assetsDir,
        "--cache-dir",
        join(tmp, "cache"),
        "--unknown",
      ]);
      expect(parsed.mode).toBe("extract");
      expect(parsed.gameDir).toBe(assetsDir);

      const logs: string[] = [];
      runExtractorCli(["help"], (l) => logs.push(l));
      runExtractorCli(["audit", "--game-dir", assetsDir], (l) => logs.push(l));
      runExtractorCli(["audit"], (l) => logs.push(l));
      runExtractorCli(["convert-3d", "--cache-dir", join(tmp, "cache")], (l) =>
        logs.push(l),
      );
      expect(logs).toHaveLength(4);
      expect(logs[1]).toContain('"verifiedFamilies":["souls"]');

      const badCache = join(tmp, "bad-cache");
      mkdirSync(badCache, { recursive: true });
      writeFileSync(
        join(badCache, "index-snapshot.json"),
        '{"corrupt":true}',
        "utf8",
      );
      const diffRes = executeSnapshotDiffCommand(badCache, [
        { keyHash: "h1", rawSize: 12, sha256: "1".repeat(64) },
      ]);
      expect(diffRes.added).toHaveLength(1);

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
