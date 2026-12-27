/** @file PR-03 局部合并身份保护、新式神稀有度、扩展 AI 预设与全栏诚实四态（含 HonorsPanel 单侧失败隔离）回归测试。 */
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { AccountProfileCard } from '../../src/features/account-read/components/AccountProfileCard';
import { HonorsPanel } from '../../src/features/account-read/components/HonorsPanel';
import { buildAccountLists } from '../../src/features/account-read/model/account-lists';
import { summarizeHeroes } from '../../src/features/characters/hero-summary';
import { TeamPresetPanel } from '../../src/features/team-presets/components/TeamPresetPanel';
import {
  EXTENDED_LOCKED_AI_SKILL_INDEX,
  parseTeamPresets,
} from '../../src/features/team-presets/model/preset-validation';
import { mergeScopedPlayerSnapshot } from '../../src/shared/stores/sync-queue-store';
import type { AccountSnapshot } from '../../src/shared/types/account-types';
import {
  REAL_MACHINE_FULL_SNAPSHOT_FIXTURE,
  REAL_MACHINE_UNEQUIPPED_FRAME_PROFILE_DELTA,
} from '../fixtures/real-machine/player-snapshots';

describe('PR-03 — 局部合并身份保护、扩展预设与诚实四态精确分流回归测试', () => {
  it('[正反双测] M-24(merge): 局部合并清理卸下头像框省略键，但绝不误删缺省的核心角色身份键', () => {
    const merged = mergeScopedPlayerSnapshot(
      structuredClone(REAL_MACHINE_FULL_SNAPSHOT_FIXTURE) as Record<string, unknown>,
      structuredClone(REAL_MACHINE_UNEQUIPPED_FRAME_PROFILE_DELTA) as Record<string, unknown>,
      ['profile'],
    );
    expect('avatar_frame_id' in merged).toBe(false);
    expect('avatar_frame_item_id' in merged).toBe(false);
    expect(Array.isArray(merged.souls)).toBe(true);

    const missingIdentityMerged = mergeScopedPlayerSnapshot(
      { server_id: 10001, short_id: 8899001, name: '晴明', avatar_frame_id: 7021 },
      { signTotal: 2502 },
      ['profile'],
    );
    expect(missingIdentityMerged.server_id).toBe(10001);
    expect(missingIdentityMerged.short_id).toBe(8899001);
    expect(missingIdentityMerged.name).toBe('晴明');
    expect('avatar_frame_id' in missingIdentityMerged).toBe(false);
  });

  it('[正反双测] M-22 & M-23: 新式神保留原生整数稀有度，扩展 AI 技能目标字典与负整数归一化就绪', () => {
    const summaries = summarizeHeroes(
      [{ heroId: 99901, name: '新上线SP式神', rarity: 5, level: 40, star: 6 }],
      {},
    );
    expect(summaries[0]?.rarity).toBe('SP');

    const parsedPresets = parseTeamPresets(REAL_MACHINE_FULL_SNAPSHOT_FIXTURE.team_presets);
    expect(parsedPresets.status).toBe('ready');
    if (parsedPresets.status === 'ready') {
      expect(parsedPresets.data.teams[0]?.onmyojiAiSkill).toBe(EXTENDED_LOCKED_AI_SKILL_INDEX);
      expect(parsedPresets.data.teams[0]?.heroAiSkills).toEqual([
        EXTENDED_LOCKED_AI_SKILL_INDEX,
        EXTENDED_LOCKED_AI_SKILL_INDEX,
      ]);
    }
  });

  it('[正反双测] M-24(UI): AccountProfileCard 区分图鉴读取失败、HonorsPanel 单侧 achievements 报错绝不误杀已读徽章', () => {
    const failedSnap: AccountSnapshot = {
      name: '诚实四态号',
      souls: [{ uid: 'stale', strongLevel: 15 }],
      badges: [{ id: 950052, name: '崭露头角', category: '斗技' }],
      achievements: null,
      errors: {
        heroes: 'err-h',
        collected_hero_ids: 'err-col',
        souls: 'err-s',
        honors: "achievements: ValueError('permanent achievements are not loaded')",
        team_presets: 'err-p',
      },
    };
    expect(buildAccountLists(failedSnap).souls).toBeUndefined();
    const noop = () => {};
    render(
      <>
        <AccountProfileCard snapshot={failedSnap} active={false} busy={false} onOpen={noop} />
        <HonorsPanel data={failedSnap} />
        <TeamPresetPanel snapshot={failedSnap} presets={{ status: 'missing' }} goToReading={noop} />
      </>,
    );
    expect(screen.getAllByText('读取失败').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText('图鉴读取失败')).toBeTruthy();
    expect(screen.getByText('队伍预设读取失败')).toBeTruthy();
    // 徽章分栏不受单侧 `achievements:` 错误污染，仍正常显示已获得计数 `1 / ...`。
    const badgeTab = screen.getByText(/徽章 1 \//);
    expect(badgeTab).toBeTruthy();
    fireEvent.click(badgeTab);
    expect(screen.queryByText(/permanent achievements are not loaded/)).toBeNull();
  });
});
