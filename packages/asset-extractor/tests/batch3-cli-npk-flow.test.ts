/** @file 批次 3 回归单测：CLI diff/extract 接入真实 NXPK 静态包扫描与差集演进。 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  runExtractorCli,
  scanGameDirectoryNpkEntries,
  scanNpkFileReadonly,
} from "../src/cli/index.ts";

/** 构造标准 28 字节紧凑索引的最小 NXPK 测试二进制包。 */
function buildMockNxpkBuffer(
  items: readonly { readonly keyHash: number; readonly data: Buffer }[],
): Buffer {
  const header = Buffer.alloc(24);
  header.write("NXPK", 0, "ascii");
  header.writeUInt32LE(items.length, 4);
  const chunks: Buffer[] = [header];
  const offsets: number[] = [];
  let cursor = 24;
  for (const item of items) {
    offsets.push(cursor);
    chunks.push(item.data);
    cursor += item.data.length;
  }
  header.writeUInt32LE(cursor, 20);
  const table = Buffer.alloc(items.length * 28);
  items.forEach((item, idx) => {
    const base = idx * 28;
    table.writeUInt32LE(item.keyHash, base);
    table.writeUInt32LE(offsets[idx]!, base + 4);
    table.writeUInt32LE(item.data.length, base + 8);
    table.writeUInt32LE(item.data.length, base + 12);
    table.writeUInt32LE(0x12345678, base + 16);
  });
  chunks.push(table);
  return Buffer.concat(chunks);
}

describe("批次 3 CLI 真实 NXPK 只读扫描与差集演进", () => {
  it("扫描多版本 NXPK 静态包完成 diff 落盘与 extract 预检而不破坏基准快照", () => {
    const tmp = mkdtempSync(join(tmpdir(), "zaiji-b3-npk-cli-"));
    try {
      const gameDir = join(tmp, "game");
      const cacheDir = join(tmp, "cache");
      mkdirSync(join(gameDir, "res"), { recursive: true });
      const pkgPath = join(gameDir, "res", "ui.npk");

      writeFileSync(pkgPath, Buffer.from("short"));
      expect(() => scanNpkFileReadonly(pkgPath)).toThrow("最小头部 24 字节");
      writeFileSync(pkgPath, Buffer.alloc(28));
      expect(() => scanNpkFileReadonly(pkgPath)).toThrow("魔数不是 NXPK");

      writeFileSync(
        pkgPath,
        buildMockNxpkBuffer([
          { keyHash: 0x10, data: Buffer.from("alpha") },
          { keyHash: 0x20, data: Buffer.from("alpha") },
          { keyHash: 0x30, data: Buffer.alloc(0) },
        ]),
      );
      const out: string[] = [];
      expect(
        runExtractorCli(
          ["diff", "--game-dir", gameDir, "--cache-dir", cacheDir],
          (l) => out.push(l),
        ),
      ).toBe(0);
      expect(JSON.parse(out[0]!)).toMatchObject({
        ok: true,
        packageCount: 1,
        unchangedCount: 0,
      });

      writeFileSync(
        pkgPath,
        buildMockNxpkBuffer([
          { keyHash: 0x10, data: Buffer.from("alpha") },
          { keyHash: 0x20, data: Buffer.from("beta-updated") },
          { keyHash: 0x30, data: Buffer.alloc(0) },
          { keyHash: 0x40, data: Buffer.from("new-entry") },
        ]),
      );
      expect(
        runExtractorCli(
          ["extract", "--game-dir", gameDir, "--cache-dir", cacheDir],
          (l) => out.push(l),
        ),
      ).toBe(2);
      expect(JSON.parse(out[1]!)).toMatchObject({
        code: "PIPELINE_ACTION_NOT_READY",
        candidateCount: 2,
      });
      expect(
        runExtractorCli(
          ["diff", "--game-dir", gameDir, "--cache-dir", cacheDir],
          (l) => out.push(l),
        ),
      ).toBe(0);
      expect(JSON.parse(out[2]!)).toMatchObject({
        ok: true,
        unchangedCount: 2,
      });
      expect(
        scanGameDirectoryNpkEntries(join(tmp, "not-exists")).packageCount,
      ).toBe(0);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });
});
