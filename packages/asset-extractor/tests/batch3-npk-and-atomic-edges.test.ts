/** @file 批次 3 扩展回归单测：路径越界断言、原子替换失败清理与 NXPK 扫描异常/重叠预算分支。 */
import {
  closeSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  executeSnapshotDiffCommand,
  readSnapshotFile,
  scanNpkFileReadonly,
} from "../src/cli/index.ts";
import { readExactSlice } from "../src/cli/npk-scanner.ts";
import {
  assertPathContainedInRoot,
  commitClaimedAssetAtomically,
  writeFileAtomically,
} from "../src/server/studio-claim-commit.ts";

describe("批次 3 原子写盘回滚与 NXPK 边界异常覆盖", () => {
  it("校验根目录逃逸断言、重命名异常清理临时文件及非法缓存目录拦截", () => {
    const tmp = mkdtempSync(join(tmpdir(), "zaiji-b3-extra-"));
    try {
      const rootDir = resolve(tmp, "root");
      expect(() => assertPathContainedInRoot(rootDir, rootDir)).toThrow(
        "越出受控输出根目录",
      );
      expect(() =>
        assertPathContainedInRoot(rootDir, resolve(tmp, "outside")),
      ).toThrow("越出受控输出根目录");

      const target = join(tmp, "atomic.txt");
      expect(() =>
        writeFileAtomically(target, "hello", () => {
          throw new Error("simulated-rename-fail");
        }),
      ).toThrow("simulated-rename-fail");
      expect(readdirSync(tmp).filter((name) => name.includes(".tmp-"))).toEqual(
        [],
      );

      // 资产来源说明.md 被同名目录篡改占用时安全报错
      const outDir = join(tmp, "out");
      mkdirSync(join(outDir, "shikigami", "资产来源说明.md"), {
        recursive: true,
      });
      expect(() =>
        commitClaimedAssetAtomically(
          outDir,
          {
            kind: "3d",
            tempId: "cand_1",
            verifiedGameId: "901",
            displayName: "目录冲突",
            family: "shikigami",
            sourcePackage: "m.npk",
            sha256: "a".repeat(64),
            extractedDate: "2026-12-26",
          },
          new Uint8Array([1, 2]),
        ),
      ).toThrow("资产来源说明文件不可为符号链接或目录");

      // 快照文件本身为目录或缓存路径为普通文件时的防御分支
      const dirAsSnap = join(tmp, "dir-snap");
      mkdirSync(dirAsSnap);
      expect(readSnapshotFile(dirAsSnap)).toEqual([]);

      const fileAsCache = join(tmp, "file-cache");
      writeFileSync(fileAsCache, "x");
      expect(() => executeSnapshotDiffCommand(fileAsCache, [])).toThrow();
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("覆盖 NXPK 超大索引表、索引越界、短读异常与重叠偏移预算熔断", () => {
    const tmp = mkdtempSync(join(tmpdir(), "zaiji-b3-npk-edge-"));
    try {
      expect(() => scanNpkFileReadonly(tmp)).toThrow("非普通文件");

      const shortFile = join(tmp, "short-read.bin");
      writeFileSync(shortFile, Buffer.from("abc"));
      const fd = openSync(shortFile, "r");
      try {
        expect(readExactSlice(fd, 0, 0).length).toBe(0);
        expect(() => readExactSlice(fd, 10, 0)).toThrow("读取字节不足");
      } finally {
        closeSync(fd);
      }

      // 声明超过 64 MiB 索引表上限
      const overTablePath = join(tmp, "over-table.npk");
      const overHeader = Buffer.alloc(24);
      overHeader.write("NXPK", 0, "ascii");
      overHeader.writeUInt32LE(3_000_000, 4);
      overHeader.writeUInt32LE(24, 20);
      writeFileSync(overTablePath, overHeader);
      expect(() => scanNpkFileReadonly(overTablePath)).toThrow("64 MiB");

      // 索引表偏移超出实际文件长度
      const truncTablePath = join(tmp, "trunc-table.npk");
      const truncHeader = Buffer.alloc(24);
      truncHeader.write("NXPK", 0, "ascii");
      truncHeader.writeUInt32LE(2, 4);
      truncHeader.writeUInt32LE(24, 20);
      writeFileSync(truncTablePath, truncHeader);
      expect(() => scanNpkFileReadonly(truncTablePath)).toThrow(
        "不足以容纳声明的索引表",
      );

      // 构造错位重叠偏移包触发 2x 文件体积累计哈希预算降级
      const payload = Buffer.alloc(512, 0x7b);
      const count = 12;
      const header = Buffer.alloc(24);
      header.write("NXPK", 0, "ascii");
      header.writeUInt32LE(count, 4);
      header.writeUInt32LE(24 + payload.length, 20);
      const table = Buffer.alloc(count * 28);
      for (let i = 0; i < count; i += 1) {
        const base = i * 28;
        table.writeUInt32LE(i + 1, base);
        table.writeUInt32LE(24 + i, base + 4);
        table.writeUInt32LE(payload.length - i, base + 8);
        table.writeUInt32LE(payload.length - i, base + 12);
        table.writeUInt32LE(0xcafebabe, base + 16);
      }
      const dosPkg = join(tmp, "overlap.npk");
      writeFileSync(dosPkg, Buffer.concat([header, payload, table]));
      const entries = scanNpkFileReadonly(dosPkg);
      expect(entries).toHaveLength(count);
      expect(entries.some((e) => e.sha256.startsWith("meta:cafebabe:"))).toBe(
        true,
      );
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });
});
