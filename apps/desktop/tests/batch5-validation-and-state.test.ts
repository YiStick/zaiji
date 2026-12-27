/**
 * @file 批次 5 回归测试：覆盖 H-05 快照深层校验、H-12 旧设置清洗、M-05 嵌套与大小护栏、M-17 负载与原型污染及 M-20 整队面板失败阻断。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parseLineupCode } from '../src/features/lineup-configurations/model/lineup-code';
import { createEmptyLineupDocument } from '../src/features/lineup-configurations/model/lineup-factories';
import {
  MAX_LINEUP_CODE_INPUT_CHARS,
  decodeTaLongCode,
} from '../src/features/lineup-configurations/model/ta-long-codec';
import {
  deserializeJsonToMsgPack,
  sanitizeTaPreservedMeta,
  serializeMsgPackForJson,
} from '../src/features/lineup-configurations/model/ta-preserved-serde';
import { sanitizeLineupDocument } from '../src/features/lineup-configurations/services/lineup-document-validator';
import {
  buildTeamSearchRequest,
  createInitialTeamBundle,
  patchTeamBundleMember,
} from '../src/features/soul-calculator/hooks/team-draft-ops';
import { precheckTeamMembers } from '../src/features/soul-calculator/hooks/useTeamMemberPanels';
import {
  LBS_COORDS_CACHE_KEY,
  buildDynamicLbsItems,
  resolveLbsSpot,
} from '../src/features/virtual-location/lbs-events';
import {
  sanitizeStoredArchiveSnapshot,
  validateSnapshotFields,
} from '../src/shared/adapters/snapshot-schema-validator';
import { sanitizeLegacySettingValue } from '../src/shared/preferences/client-settings-schema';
import {
  getWorkloadSnapshot,
  setSoulCalcTaskBusy,
  updateWorkloadState,
} from '../src/shared/stores/workload-store';
import { decodeQrFromImageFile } from '../src/shared/utils/qr-code';
import { createMemoryStorage } from './helpers/lineup-test-fixtures';

describe('Batch 5 — 数据深层校验、输入护栏与全局状态竞态', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', createMemoryStorage());
    updateWorkloadState({ multiLaunching: false, calculatingSouls: false, windowHidden: false });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('H-05: 深层拦截畸形 items / achievements / badges 元素，同时放行真实 0 与 null 四态', () => {
    expect(() =>
      validateSnapshotFields({ items: [{ id: 1, name: '勾玉', amount: Number.NaN }] }),
    ).toThrow(/items.*amount/);
    expect(() => validateSnapshotFields({ items: [{ id: 1, amount: 5, name: {} }] })).toThrow(
      /items.*name/,
    );
    expect(() =>
      validateSnapshotFields({ achievements: [{ id: 10, name: '非酋', rewards: 'bad' }] }),
    ).toThrow(/achievements.*rewards/);
    expect(
      sanitizeStoredArchiveSnapshot({
        achievements: [{ id: 10, name: '非酋', rewards: [{ id: 1, name: '勾玉', amount: '100' }] }],
      }),
    ).toBeNull();

    const valid = validateSnapshotFields({
      items: [{ id: 1, name: '勾玉', amount: 0 }],
      achievements: [
        {
          id: 10,
          name: '非酋初级',
          finished: null,
          claimed: null,
          rewards: [{ id: 900002, name: '勾玉', amount: 1000 }],
        },
      ],
    });
    expect(valid.items).toHaveLength(1);
    expect(valid.achievements).toHaveLength(1);
  });

  it('H-12: sanitizeLegacySettingValue 自动清洗不合规 HTTP 镜像前缀并保留其余字段', () => {
    const legacy = JSON.stringify({
      version: 1,
      mirrorPrefix: 'http://insecure.local:8080/',
      autoCheckOnStartup: true,
    });
    const healed = JSON.parse(sanitizeLegacySettingValue('zaiji-app-updater-v1', legacy)) as {
      autoCheckOnStartup: boolean;
      mirrorPrefix: string;
    };
    expect(healed.autoCheckOnStartup).toBe(true);
    expect(healed.mirrorPrefix).toBe('');
    expect(() => sanitizeLegacySettingValue('zaiji-startup-page-v1', 'deleted-page')).toThrow();
  });

  it('M-05: 限制 MsgPack 32 层嵌套、阵容白名单清洗、64KB 阵容码粘贴与 15MB 二维码图片上限', async () => {
    let deep: unknown = 'leaf';
    for (let i = 0; i < 40; i++) deep = [deep];
    expect(() => serializeMsgPackForJson(deep)).toThrow(RangeError);
    expect(() => deserializeJsonToMsgPack(deep)).toThrow(RangeError);
    expect(
      sanitizeTaPreservedMeta({
        version: 1,
        sceneId: 1,
        extType: 1,
        extBytesHex: 'abc',
        revision: 1,
      }),
    ).toBeUndefined();

    const doc = createEmptyLineupDocument('doc-1', '测试阵容');
    const badMeta = {
      version: 1,
      sceneId: 1,
      extType: 1,
      extBytesHex: '00',
      revision: 1,
      onmyojiTail: [deep],
    };
    const cleaned = sanitizeLineupDocument({
      ...doc,
      unexpectedRootField: 'drop-me',
      variants: [{ ...doc.variants[0], unexpectedVariantField: 123, taPreservedMeta: badMeta }],
    })!;
    expect(cleaned).not.toBeNull();
    expect('unexpectedRootField' in cleaned).toBe(false);
    expect('unexpectedVariantField' in cleaned.variants[0]).toBe(false);
    expect(cleaned.variants[0].taPreservedMeta).toBeUndefined();

    const hugeCode = `#TA#${'A'.repeat(MAX_LINEUP_CODE_INPUT_CHARS + 10)}`;
    expect(() => decodeTaLongCode(hugeCode)).toThrow(/64 KB/);
    expect(parseLineupCode(hugeCode).ok).toBe(false);

    const hugeFile = new File(['x'], 'huge.png', { type: 'image/png' });
    Object.defineProperty(hugeFile, 'size', { value: 16 * 1024 * 1024 });
    await expect(decodeQrFromImageFile(hugeFile)).rejects.toThrow(/15 MB/);
  });

  it('M-17: 多计算任务独立引用计数互不误清，LBS 缓存免疫 toString/constructor/__proto__', async () => {
    setSoulCalcTaskBusy('calc-single', true);
    setSoulCalcTaskBusy('soul-analysis', true);
    setSoulCalcTaskBusy('calc-single', false);
    expect(getWorkloadSnapshot().calculatingSouls).toBe(true);
    setSoulCalcTaskBusy('soul-analysis', false);
    expect(getWorkloadSnapshot().calculatingSouls).toBe(false);

    localStorage.setItem(
      LBS_COORDS_CACHE_KEY,
      '{"__proto__":{"lat":30,"lng":120},"正常展馆":{"lat":31.2,"lng":121.5}}',
    );
    const items = buildDynamicLbsItems(
      [
        {
          title: '维护公告',
          url: 'https://yys.163.com/news/1',
          published: '2026-05-01',
          maintenance: '2026-05-01',
          activities: [],
          lbsEvents: [
            {
              title: '鬼王',
              start: '2026-05-01',
              locations: ['toString', 'constructor', '__proto__', '正常展馆'],
            },
          ],
        },
      ],
      '2026-05-01',
    );
    expect(items[0].spots.map((s) => s.coords)).toEqual([
      null,
      null,
      null,
      { lat: 31.2, lng: 121.5 },
    ]);
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response('[]'));
    expect(await resolveLbsSpot('toString')).toBeNull();
  });

  it('M-20: 整队非满星裸面板加载失败时阻断虚假六星求解，切换形态或自定义面板后恢复', () => {
    const base = createInitialTeamBundle();
    const bundle = {
      ...base,
      members: [
        { ...base.members[0], star: 5, level: 35, panelLoadError: '离线面板表读取失败' },
        base.members[1],
      ],
    };
    expect(precheckTeamMembers([], bundle, buildTeamSearchRequest(null, bundle))?.error).toContain(
      '裸面板加载失败',
    );
    const recovered = patchTeamBundleMember(bundle, bundle.members[0].id, {
      base: bundle.members[0].base,
    });
    expect(recovered.members[0].panelLoadError).toBeUndefined();
    expect(precheckTeamMembers([], recovered, buildTeamSearchRequest(null, recovered))).toBeNull();
  });
});
