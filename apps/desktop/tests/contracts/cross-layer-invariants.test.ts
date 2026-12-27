/** @file PR-02 跨层契约单一真源（SSOT）对拍与 Tauri 宿主三大物理静态门禁正反双极回归测试。 */
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { EIGHT_SYNC_SCOPES } from '@zaiji/game-assets';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_KYOKOTSU_ORBS,
  MAX_LINEUP_DIFFICULTY,
} from '../../src/features/lineup-configurations/model/lineup-constants';
import { lineupRecommendations } from '../../src/features/lineup-recommendations/catalog';
import { resolveKyokotsuOrbs } from '../../src/features/soul-calculator/model/set-damage-bonus';
import { SCOPE_ERROR_KEYS, SNAPSHOT_KEYS_BY_SCOPE } from '../../src/shared/model/snapshot-scopes';
import {
  APP_UPDATE_MANIFEST_KIND,
  MAX_DELTA_DOWNLOAD_BYTES,
  MAX_DELTA_FILE_OPS,
  MAX_FULL_INSTALLER_BYTES,
  UPDATE_ENVELOPE_FORMAT,
} from '../../tools/updater/pack-update-verify.ts';
import { auditTauriSourceGuards } from '../../tools/verify-tauri-guards.ts';
import type { TauriGuardsBaseline } from '../../tools/verify-tauri-guards-baseline.ts';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');

const EMPTY_TAURI_BASELINE: TauriGuardsBaseline = {
  sharedReadonlyCommands: new Set(['append_client_logs']),
  legacyPendingAclCommands: new Set(),
  legacyOffThreadWindowSyncQuota: {},
  legacyCreateDirAllQuota: {},
};

describe('PR-02 — 跨层契约单一真源与 Tauri 宿主物理静态门禁', () => {
  it('[SSOT 对拍] TS 发版工具 pack-update / pack-update-verify 与 Rust manifest_validate 常量严格相等', () => {
    const rustValidate = readFileSync(
      join(repoRoot, 'apps/desktop/src-tauri/src/updater/manifest_validate.rs'),
      'utf8',
    );
    const rustManifest = readFileSync(
      join(repoRoot, 'apps/desktop/src-tauri/src/updater/manifest.rs'),
      'utf8',
    );
    const packUpdateTs = readFileSync(
      join(repoRoot, 'apps/desktop/tools/updater/pack-update.ts'),
      'utf8',
    );

    const deltaMib = Number(
      /MAX_DELTA_DOWNLOAD_BYTES:\s*u64\s*=\s*(\d+)\s*\*\s*1024\s*\*\s*1024/.exec(rustValidate)?.[1],
    );
    const fullMib = Number(
      /MAX_FULL_INSTALLER_BYTES:\s*u64\s*=\s*(\d+)\s*\*\s*1024\s*\*\s*1024/.exec(rustValidate)?.[1],
    );
    const maxOps = Number(/delta\.files\.len\(\)\s*>\s*(\d+)/.exec(rustValidate)?.[1]);

    expect(MAX_DELTA_DOWNLOAD_BYTES).toBe(deltaMib * 1024 * 1024);
    expect(MAX_FULL_INSTALLER_BYTES).toBe(fullMib * 1024 * 1024);
    expect(MAX_DELTA_FILE_OPS).toBe(maxOps);
    expect(rustValidate).toContain(`"${APP_UPDATE_MANIFEST_KIND}"`);
    expect(rustManifest).toContain(`"${UPDATE_ENVELOPE_FORMAT}"`);
    for (const sym of [
      'MAX_DELTA_FILE_OPS',
      'MAX_DELTA_DOWNLOAD_BYTES',
      'MAX_FULL_INSTALLER_BYTES',
      'UPDATE_ENVELOPE_FORMAT',
    ]) {
      expect(packUpdateTs).toContain(sym);
    }
  });

  it('[SSOT 对拍] Rust LivePlayer 全部业务字段（兼容复合/跨行 serde 属性）100% 纳入前端 8 域映射表', () => {
    const livePlayerRs = readFileSync(
      join(repoRoot, 'apps/desktop/src-tauri/src/reader/live_reader_result.rs'),
      'utf8',
    );
    const structBlock =
      /pub\(crate\)\s+struct\s+LivePlayer\s*\{([\s\S]*?)\r?\n\}/.exec(livePlayerRs)?.[1] ?? '';
    expect(structBlock.length).toBeGreaterThan(0);
    const mappedKeys = new Set<string>(Object.values(SNAPSHOT_KEYS_BY_SCOPE).flat());

    const skipFields: string[] = [];
    let attrBuf = '';
    for (const rawLine of structBlock.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('//')) continue;
      if (line.startsWith('#[') || (attrBuf && !attrBuf.endsWith(']'))) {
        attrBuf += ` ${line}`;
        continue;
      }
      const fieldMatch = /^(?:pub(?:\([^)]*\))?\s+)?([A-Za-z0-9_]+)\s*:/.exec(line);
      if (fieldMatch) {
        const rename = /\brename\s*=\s*"([^"]+)"/.exec(attrBuf)?.[1];
        const wireKey = rename ?? fieldMatch[1]!;
        if (!['pid', 'captured_at', 'errors'].includes(wireKey)) {
          expect(mappedKeys.has(wireKey), `LivePlayer 字段 ${wireKey} 漏配`).toBe(true);
        }
        if (/\bskip_serializing_if\b/.test(attrBuf)) skipFields.push(wireKey);
        attrBuf = '';
      }
    }
    expect(skipFields.sort()).toEqual(['avatar_frame_id', 'avatar_frame_item_id', 'avatar_url']);

    const expectedScopes = EIGHT_SYNC_SCOPES.map((s) => s.id).sort();
    expect(Object.keys(SNAPSHOT_KEYS_BY_SCOPE).sort()).toEqual(expectedScopes);
    expect(Object.keys(SCOPE_ERROR_KEYS).sort()).toEqual(expectedScopes);
    const liveReaderRs = readFileSync(
      join(repoRoot, 'apps/desktop/src-tauri/src/reader/live_reader.rs'),
      'utf8',
    );
    const rustScopes = [
      ...(
        /ALLOWED_READ_SCOPES:\s*\[&str;\s*8\]\s*=\s*\[([\s\S]*?)\];/.exec(liveReaderRs)?.[1] ?? ''
      ).matchAll(/"([a-z_]+)"/g),
    ]
      .map((m) => m[1]!)
      .sort();
    expect(rustScopes).toEqual(expectedScopes);
  });

  it('[正反双测] Tauri 静态门禁拦截 #[command] 别名、异线程 spawn 同步调窗与函数引用 create_dir_all，零误伤泛型返回数组及嵌套计数', () => {
    const unsafeTauriCode = [
      '#[command]',
      'pub(crate) async fn leak_short_attr(app: AppHandle) -> Result<(), String> { Ok(()) }',
      'impl MultiEventSink for BadSink {',
      '  fn on_open(&self) { thread::spawn(move || { let _ = w.show(); }); }',
      '}',
      'pub fn sneaky_dirs(ds: Vec<PathBuf>) { let _ = ds.into_iter().try_for_each(std::fs::create_dir_all); }',
    ].join('\n');
    const res = auditTauriSourceGuards(
      'apps/desktop/src-tauri/src/new_feature.rs',
      unsafeTauriCode,
      EMPTY_TAURI_BASELINE,
    );
    expect(res).toHaveLength(3);
    expect(res.some((v) => v.reason.includes('当前 1，上限 0'))).toBe(true);

    const safeTauriCode = [
      '#[tauri::command]',
      'pub(crate) fn generic_ret<F: Fn()>(window: WebviewWindow) -> [u8; { 4 + 4 }] {',
      '  let _ = require_main_window(&window);',
      '  [0; 8]',
      '}',
      '#[tauri::command]',
      'pub(crate) async fn append_client_logs() -> Result<(), String> { Ok(()) }',
      'impl MultiEventSink for GoodSink {',
      '  fn on_open(&self) {',
      '    let h = self.0.clone();',
      '    let _ = self.0.run_on_main_thread(move || {',
      '      if let Some(w) = h.get_webview_window("main") { let _ = w.show(); }',
      '    });',
      '  }',
      '}',
    ].join('\n');
    expect(
      auditTauriSourceGuards(
        'apps/desktop/src-tauri/src/safe_feature.rs',
        safeTauriCode,
        EMPTY_TAURI_BASELINE,
      ),
    ).toEqual([]);
  });

  it('[SSOT 对拍] 阵容最大星级难度 MAX_LINEUP_DIFFICULTY 与 UI 选项、推荐目录及狂骨默认火数严格一致', () => {
    const boardTsx = readFileSync(
      join(
        repoRoot,
        'apps/desktop/src/features/lineup-configurations/components/LineupFormationBoard.tsx',
      ),
      'utf8',
    );
    const uiStars = (
      /DIFFICULTY_OPTIONS\s*=\s*\[([^\]]+)\]/.exec(boardTsx)?.[1].match(/\d+/g) ?? []
    ).map(Number);
    expect(Math.max(...uiStars)).toBe(MAX_LINEUP_DIFFICULTY);
    const maxRecDifficulty = Math.max(...lineupRecommendations.map((item) => item.difficulty));
    expect(maxRecDifficulty).toBeLessThanOrEqual(MAX_LINEUP_DIFFICULTY);
    expect(DEFAULT_KYOKOTSU_ORBS).toBe(resolveKyokotsuOrbs());
  });
});
