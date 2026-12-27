/** @file PR-04A 正反双极与跨会话冷启动回归测试（一）：6★ 多技能阵容同构读写、坏档原位隔离与预设导入诚实四态。 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LineupConfigurationsPage } from '../../src/features/lineup-configurations/LineupConfigurationsPage';
import { LineupImportPresetDialog } from '../../src/features/lineup-configurations/components/LineupImportPresetDialog';
import { createBuiltinLineupDocuments } from '../../src/features/lineup-configurations/data/lineup-builtins';
import { convertPresetToLineupDocument } from '../../src/features/lineup-configurations/model/lineup-bridge-preset';
import { validateLineupDocumentIssue } from '../../src/features/lineup-configurations/services/lineup-document-validator';
import {
  LINEUP_LIBRARY_STORAGE_KEY,
  exportCorruptedLineupsJson,
  getCorruptedLineups,
  loadLineupLibrary,
  saveLineupLibrary,
  upsertLineupDocument,
} from '../../src/features/lineup-configurations/services/lineup-storage';
import { REAL_MACHINE_SIX_STAR_MULTI_SKILL_SAMPLE } from '../fixtures/real-machine/lineup-and-rule-samples';
import { simulateColdRestart } from '../helpers/simulate-cold-restart';

describe('PR-04A（一）— 阵容同构读写、坏档原位隔离与预设导入诚实四态', () => {
  beforeEach(() => {
    localStorage.clear();
    loadLineupLibrary();
  });

  afterEach(() => {
    cleanup();
    localStorage.clear();
    loadLineupLibrary();
  });

  it('[H-04 冷启动往返 & 正反双测] 6★ 难度与 10 技能多姿态预设写入后冷启动无损保留，越界脏文档写前强拦', async () => {
    const kinnara = REAL_MACHINE_SIX_STAR_MULTI_SKILL_SAMPLE.presetHeroWithTenSkills;
    const presetDoc = convertPresetToLineupDocument(
      {
        id: 'preset-kinnara',
        name: '六星逢魔紧那罗',
        onmyojiUid: 'onm-nan',
        hunlingUid: 'hun-bad',
        heroUids: [kinnara.heroUid, null, null, null, null],
        heroAiSkills: [-2, 0, 0, 0, 0],
        loadouts: {},
      },
      {
        name: '阴阳师大人',
        heroes: [
          { uid: 'onm-nan', heroId: 10, selectedSkillIds: [Number.NaN], skills: [] },
          {
            ...kinnara,
            selectedSkillIds: [...kinnara.selectedSkillIds],
            skills: [...kinnara.skills],
          },
        ],
        hunlings: [{ uid: 'hun-bad', id: 'not-a-number', marks: [8] }],
      },
      '逢魔组',
    );
    const sixStarDoc = {
      ...presetDoc,
      difficulty: REAL_MACHINE_SIX_STAR_MULTI_SKILL_SAMPLE.difficulty,
    };
    const v0 = sixStarDoc.variants[0];
    expect([v0.onmyoji.hunlingId, v0.slots[0].skills, v0.slots[0].aiSkill]).toEqual([
      null,
      [5, 5, 5],
      99,
    ]);
    expect(validateLineupDocumentIssue(sixStarDoc)).toBeNull();

    const initialStore = loadLineupLibrary();
    const afterSave = upsertLineupDocument(initialStore, sixStarDoc);
    expect(afterSave.documents[0].id).toBe(sixStarDoc.id);

    expect(validateLineupDocumentIssue({ ...sixStarDoc, difficulty: 7 })).toBe('文档顶层字段非法');
    const overSkillsDoc = {
      ...sixStarDoc,
      id: 'bad-over-skills',
      variants: [
        {
          ...sixStarDoc.variants[0],
          slots: [
            { ...sixStarDoc.variants[0].slots[0], skills: [1, 2, 3, 4, 5, 6, 7, 8, 9] },
            ...sixStarDoc.variants[0].slots.slice(1),
          ],
        },
      ],
    };
    expect(validateLineupDocumentIssue(overSkillsDoc)).toBe('slot 字段非法');
    expect(upsertLineupDocument(afterSave, overSkillsDoc)).toBe(afterSave);
    expect(
      saveLineupLibrary({ version: 1, activeDocId: overSkillsDoc.id, documents: [overSkillsDoc] }),
    ).toBe(false);

    const badOptionalSoulDoc = {
      ...sixStarDoc,
      variants: [
        {
          ...sixStarDoc.variants[0],
          slots: [
            {
              ...sixStarDoc.variants[0].slots[0],
              soul: {
                ...sixStarDoc.variants[0].slots[0].soul,
                calculatorMetric: 'invalidMetric' as never,
              },
            },
          ],
        },
      ],
    };
    expect(validateLineupDocumentIssue(badOptionalSoulDoc)).toBe('soul 基础字段非法');

    await simulateColdRestart();
    const coldLoaded = loadLineupLibrary();
    const restored = coldLoaded.documents.find((d) => d.id === sixStarDoc.id);
    expect(restored?.difficulty).toBe(6);
    expect(restored?.variants[0].slots[0].skills).toEqual([5, 5, 5]);
    expect(getCorruptedLineups()).toEqual([]);
  });

  it('[决策 3 零静默删档] 存量坏档原位隔离展示告警并支持 JSON 导出，编辑其他有效阵容再冷启动仍不丢失坏档', async () => {
    const emptyRefA = getCorruptedLineups();
    loadLineupLibrary();
    expect(Object.is(emptyRefA, getCorruptedLineups())).toBe(true);

    const builtins = createBuiltinLineupDocuments();
    const brokenEntry = { id: 'corrupt-legacy-1', title: '残损阵容', difficulty: 999 };
    localStorage.setItem(
      LINEUP_LIBRARY_STORAGE_KEY,
      JSON.stringify({
        version: 1,
        activeDocId: builtins[0].id,
        documents: [builtins[0], brokenEntry],
        corruptedDocuments: 'scalar-corrupted-payload',
      }),
    );

    const loaded = loadLineupLibrary();
    expect(loaded.documents).toHaveLength(1);
    expect(getCorruptedLineups()).toHaveLength(2);
    expect(getCorruptedLineups()[0].rawId).toBe('corrupt-legacy-1');

    render(<LineupConfigurationsPage snapshot={null} />);
    expect(screen.getByText(/2 条本地阵容记录结构损坏已原位隔离/)).toBeTruthy();
    expect(JSON.parse(exportCorruptedLineupsJson()).corruptedCount).toBe(2);

    upsertLineupDocument(loaded, { ...builtins[0], title: '已修改标题的有效阵容' });
    await simulateColdRestart();
    const coldLoaded = loadLineupLibrary();
    expect(coldLoaded.documents[0].title).toBe('已修改标题的有效阵容');
    expect(getCorruptedLineups()).toHaveLength(2);
    expect(getCorruptedLineups()[0].rawId).toBe('corrupt-legacy-1');
  });

  it('[M-24] LineupImportPresetDialog 严格区分读取失败、结构异常、未读取与真实 0 支预设', () => {
    const noop = vi.fn();
    const { rerender } = render(
      <LineupImportPresetDialog
        initialTab="presets"
        snapshot={{ errors: { team_presets: '进程句柄已失效' } }}
        onImportDocument={noop}
        onClose={noop}
      />,
    );
    expect(screen.getByText('队伍预设读取失败：进程句柄已失效')).toBeTruthy();
    expect(screen.getByRole('tab', { name: /当前账号「我的预设」（读取失败）/ })).toBeTruthy();
    const show = (snap: Parameters<typeof LineupImportPresetDialog>[0]['snapshot']) =>
      rerender(
        <LineupImportPresetDialog
          initialTab="presets"
          snapshot={snap}
          onImportDocument={noop}
          onClose={noop}
        />,
      );
    show({ team_presets: 'corrupted-payload' as never });
    expect(screen.getByText(/队伍预设读取失败：数据结构异常/)).toBeTruthy();
    show({ heroes: [] });
    expect(screen.getByText(/尚未读取队伍预设（未读取）/)).toBeTruthy();
    show({ team_presets: { teams: [], groups: [], equipmentError: null } });
    expect(screen.getByText('当前账号在游戏内暂无队伍预设（共 0 支）。')).toBeTruthy();
    fireEvent.click(screen.getByRole('tab', { name: /阵容推荐/ }));
    expect(screen.getAllByText('导入二改').length).toBeGreaterThan(0);
  });
});
