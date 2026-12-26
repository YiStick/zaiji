/** @file @zaiji/asset-extractor CLI、本地 BFF 与 Web 认领台共用契约及运行时校验。 */

/** 静态包索引快照单条记录。 */
export interface SnapshotEntryRecord {
  readonly keyHash: string;
  readonly rawSize: number;
  readonly sha256: string;
}

/** 增量差集比对报告。 */
export interface SnapshotDiffResult {
  readonly added: readonly SnapshotEntryRecord[];
  readonly changed: readonly SnapshotEntryRecord[];
  readonly unchangedCount: number;
}

/** 待认领 2D 切片候选条目。 */
export interface Candidate2DSprite {
  readonly tempId: string;
  readonly frameName: string;
  readonly width: number;
  readonly height: number;
  readonly pixelSha256: string;
  readonly previewUrl: string;
  readonly sourcePackage: string;
}

/** 待核验 3D 模型候选条目。 */
export interface Candidate3DModel {
  readonly tempId: string;
  readonly branch: "shikigami" | "onmyoji";
  readonly glbFileName: string;
  readonly sha256: string;
  readonly actions: readonly string[];
  readonly sourcePackage: string;
}

/** 维护者人工核实后提交的原子认领归档请求（严禁自动猜 ID）。 */
export interface ClaimCommitPayload {
  readonly kind: "2d" | "3d";
  readonly tempId: string;
  readonly verifiedGameId: string;
  readonly displayName: string;
  readonly family: string;
  readonly sourcePackage: string;
  readonly sha256: string;
  readonly extractedDate: string;
}

/** 比对前后两版静态包索引快照，仅筛选新增或哈希变更条目。 */
export function diffSnapshotEntries(
  previous: readonly SnapshotEntryRecord[],
  current: readonly SnapshotEntryRecord[],
): SnapshotDiffResult {
  const prevMap = new Map(previous.map((item) => [item.keyHash, item]));
  const added: SnapshotEntryRecord[] = [];
  const changed: SnapshotEntryRecord[] = [];
  let unchangedCount = 0;

  for (const entry of current) {
    const old = prevMap.get(entry.keyHash);
    if (!old) {
      added.push(entry);
    } else if (old.sha256 !== entry.sha256 || old.rawSize !== entry.rawSize) {
      changed.push(entry);
    } else {
      unchangedCount += 1;
    }
  }
  return { added, changed, unchangedCount };
}

/** 允许作为安全文件名/目录段的字符集（字母、数字、连字符与下划线，最长 64 字符）。 */
const SAFE_SEGMENT_PATTERN = /^[a-z0-9][a-z0-9_-]{0,63}$/i;
/** Windows 保留设备名，禁止作为资产目录或文件名。 */
const WINDOWS_RESERVED_NAME = /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;

/**
 * 校验标识符是否为严格单段安全路径段（拒绝 ..、斜杠、冒号、Windows 保留设备名及首尾空白）。
 * @param val 待核验路径段字符串。
 * @returns 安全可用时返回 true。
 */
export function isSafePathSegment(val: string): boolean {
  if (val !== val.trim()) return false;
  return SAFE_SEGMENT_PATTERN.test(val) && !WINDOWS_RESERVED_NAME.test(val);
}

/** 检查字符串是否含 ASCII 控制字符（含 CR/LF/NUL/DEL）。 */
function hasControlChar(text: string): boolean {
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) return true;
  }
  return false;
}

/** 严格按 unknown 校验外部提交的认领请求体（含 tempId / family / verifiedGameId 路径段白名单）。 */
export function parseClaimCommitPayload(
  raw: unknown,
): ClaimCommitPayload | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  if (r.kind !== "2d" && r.kind !== "3d") return null;
  const strFields = [
    "tempId",
    "verifiedGameId",
    "displayName",
    "family",
    "sourcePackage",
    "sha256",
    "extractedDate",
  ] as const;
  for (const key of strFields) {
    const val = r[key];
    if (typeof val !== "string" || !val.trim() || hasControlChar(val)) {
      return null;
    }
  }
  const tempId = (r.tempId as string).trim();
  const verifiedGameId = (r.verifiedGameId as string).trim();
  const family = (r.family as string).trim();
  if (
    !isSafePathSegment(r.tempId as string) ||
    !isSafePathSegment(r.verifiedGameId as string) ||
    !isSafePathSegment(r.family as string)
  ) {
    return null;
  }
  if (!/^[a-f0-9]{64}$/i.test(r.sha256 as string)) return null;
  return {
    kind: r.kind,
    tempId,
    verifiedGameId,
    displayName: (r.displayName as string).trim(),
    family,
    sourcePackage: (r.sourcePackage as string).trim(),
    sha256: (r.sha256 as string).toLowerCase(),
    extractedDate: (r.extractedDate as string).trim(),
  };
}

/** 转义 Markdown 表格单元格中的竖线与反引号，防止破坏来源登记表结构。 */
function escapeMarkdownCell(text: string): string {
  return text.replace(/[|`]/g, "\\$&");
}

/** 生成符合《资源采集与管理规范》的中文来源与哈希登记表格行。 */
export function formatProvenanceMarkdownRow(claim: ClaimCommitPayload): string {
  const tick = String.fromCharCode(96);
  return [
    "|",
    `${tick}${claim.family}/${claim.verifiedGameId}${tick}`,
    "|",
    escapeMarkdownCell(claim.displayName),
    "|",
    `${tick}${escapeMarkdownCell(claim.sourcePackage)}${tick}`,
    "| 已人工核验 |",
    escapeMarkdownCell(claim.extractedDate),
    "|",
    `${tick}${claim.sha256}${tick}`,
    "|",
  ].join(" ");
}
