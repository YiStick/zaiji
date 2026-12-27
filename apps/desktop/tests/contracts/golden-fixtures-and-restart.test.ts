/** @file PR-02 实机金样本真实编解码/校验对拍、发版打包上限拦截与跨会话冷启动仿真异常安全回归测试。 */
import { generateKeyPairSync } from 'node:crypto';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { decodeTaSoulConfig } from '../../src/features/lineup-configurations/model/ta-soul-mapping';
import { convertPingAnZhiPreset } from '../../src/features/soul-discard/model/rule-preset-pinganzhi';
import { parseSoulPlanGroups } from '../../src/features/team-presets/model/soul-plan-validation';
import { validateRuleGroup } from '../../src/shared/preferences/soul-rule-presets-schema';
import { packUpdateRelease } from '../../tools/updater/pack-update.ts';
import {
  REAL_MACHINE_LEGACY_V1_SOUL_RULE_GROUP,
  REAL_MACHINE_PINGANZHI_IMPORT_SAMPLE,
  REAL_MACHINE_SIX_STAR_MULTI_SKILL_SAMPLE,
  REAL_MACHINE_TA_SOUL_SLOT_SAMPLES,
} from '../fixtures/real-machine/lineup-and-rule-samples.ts';
import {
  REAL_MACHINE_FULL_SNAPSHOT_FIXTURE,
  REAL_MACHINE_HONEST_FOUR_STATE_SNAPSHOTS,
  REAL_MACHINE_UNEQUIPPED_FRAME_PROFILE_DELTA,
} from '../fixtures/real-machine/player-snapshots.ts';
import {
  createFreshBackendVolatileState,
  simulateColdRestart,
} from '../helpers/simulate-cold-restart.ts';

const tempDirs: string[] = [];
function makeTempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'zaiji-pr02-'));
  tempDirs.push(dir);
  return dir;
}
afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (k: string) => map.get(k) ?? null,
    key: (idx: number) => [...map.keys()][idx] ?? null,
    removeItem: (k: string) => {
      map.delete(k);
    },
    setItem: (k: string, v: string) => {
      map.set(k, String(v));
    },
  };
}

describe('PR-02 — 实机金样本真实协议对拍、发版打包上限与冷启动仿真基元', () => {
  it('[金样本真实协议对拍] 角色快照、#TA#、v1 规则与平安志导入样本全部通过对应生产模块校验', () => {
    expect(typeof REAL_MACHINE_FULL_SNAPSHOT_FIXTURE.heroes[0].rarity).toBe('number');
    expect(REAL_MACHINE_FULL_SNAPSHOT_FIXTURE.heroes[1].skills[0]).toEqual({
      skill_id: 3491,
      level: 5,
    });
    expect(REAL_MACHINE_FULL_SNAPSHOT_FIXTURE.unclaimed_foster_reward).toEqual({
      jade: 0,
      energy: 0,
    });
    expect(
      parseSoulPlanGroups(REAL_MACHINE_FULL_SNAPSHOT_FIXTURE.soul_plan_groups, new Set([1])),
    ).toHaveLength(1);
    expect('avatar_frame_id' in REAL_MACHINE_UNEQUIPPED_FRAME_PROFILE_DELTA).toBe(false);
    expect(REAL_MACHINE_HONEST_FOUR_STATE_SNAPSHOTS.genuineZero.souls).toEqual([]);
    expect(REAL_MACHINE_SIX_STAR_MULTI_SKILL_SAMPLE.difficulty).toBe(6);
    expect(() => validateRuleGroup(REAL_MACHINE_LEGACY_V1_SOUL_RULE_GROUP)).not.toThrow();
    expect(
      convertPingAnZhiPreset(
        REAL_MACHINE_PINGANZHI_IMPORT_SAMPLE as unknown as Record<string, unknown>,
      ).preset.groups.length,
    ).toBeGreaterThanOrEqual(1);
    expect(
      decodeTaSoulConfig(REAL_MACHINE_TA_SOUL_SLOT_SAMPLES.fourPlusBrokenRawConfig).mainSetId,
    ).toBe('300019');
    expect(
      decodeTaSoulConfig(REAL_MACHINE_TA_SOUL_SLOT_SAMPLES.v5ZeroSubArraysRawConfig).mainSetId,
    ).toBe('300019');
  });

  it('[正反双测] packUpdateRelease 严格拦截重复 fromVersion 与超过 256 项文件操作的增量包', () => {
    const dir = makeTempDir();
    const { privateKey, publicKey } = generateKeyPairSync('ed25519');
    const privPem = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
    const rawPub = publicKey
      .export({ type: 'spki', format: 'der' })
      .subarray(12)
      .toString('base64');
    const pubPath = join(dir, 'updater.pub');
    writeFileSync(pubPath, `${rawPub}\n`, 'utf8');

    const prevDir = join(dir, 'prev');
    const newDir = join(dir, 'new');
    mkdirSync(join(prevDir, 'pet-models'), { recursive: true });
    mkdirSync(join(newDir, 'pet-models'), { recursive: true });
    writeFileSync(join(prevDir, 'Zaiji.exe'), '__TAURI_BUNDLE_TYPE_VAR_NSS_V1');
    writeFileSync(join(newDir, 'Zaiji.exe'), '__TAURI_BUNDLE_TYPE_VAR_NSS_V2');
    for (let i = 0; i < 257; i += 1) {
      writeFileSync(join(newDir, `pet-models/f-${i}.bin`), `data-${i}`);
    }
    const installerPath = join(dir, 'setup.exe');
    writeFileSync(installerPath, 'installer-binary');

    expect(() =>
      packUpdateRelease({
        version: '0.1.2',
        releaseTag: 'v0.1.2',
        notes: 'test',
        newDir,
        fullInstallerPath: installerPath,
        previousDirs: [
          { version: '0.1.1', dir: prevDir },
          { version: '0.1.1', dir: prevDir },
        ],
        privateKeyPem: privPem,
        pubkeyPath: pubPath,
        outDir: join(dir, 'out-dup'),
      }),
    ).toThrow(/重复/);

    expect(() =>
      packUpdateRelease({
        version: '0.1.2',
        releaseTag: 'v0.1.2',
        notes: 'test',
        newDir,
        fullInstallerPath: installerPath,
        previousDirs: [{ version: '0.1.1', dir: prevDir }],
        privateKeyPem: privPem,
        pubkeyPath: pubPath,
        outDir: join(dir, 'out-257'),
      }),
    ).toThrow(/256/);
  });

  it('[异常安全与水合时序] simulateColdRestart 保持重置期间 localStorage 可读并在抛错时精确还原', async () => {
    const prevLocal = globalThis.localStorage;
    const prevSession = globalThis.sessionStorage;
    const mockLocal = createMemoryStorage();
    const mockSession = createMemoryStorage();
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: mockLocal });
    Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: mockSession });
    try {
      mockLocal.setItem('persisted-key', '{"v":1}');
      mockSession.setItem('ephemeral-tab', 'temp');
      const backend = createFreshBackendVolatileState();
      backend.verifiedPetHashes.set('shiranui', 'hash');
      let seenDuringRehydrate: string | null = null;

      await expect(
        simulateColdRestart({
          backendState: backend,
          resetMemoryStores: [
            () => {
              seenDuringRehydrate = localStorage.getItem('persisted-key');
              localStorage.setItem('dirty-temp', 'should-rollback');
              throw new Error('boom');
            },
          ],
        }),
      ).rejects.toThrow('boom');

      expect(seenDuringRehydrate).toBe('{"v":1}');
      expect(mockSession.getItem('ephemeral-tab')).toBeNull();
      expect(mockLocal.getItem('persisted-key')).toBe('{"v":1}');
      expect(mockLocal.getItem('dirty-temp')).toBeNull();
      expect(backend.verifiedPetHashes.size).toBe(0);
    } finally {
      Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: prevLocal });
      Object.defineProperty(globalThis, 'sessionStorage', {
        configurable: true,
        value: prevSession,
      });
    }
  });
});
