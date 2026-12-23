/** @file 队伍预设配速轴与契灵四态核验总览面板（基于 @zaiji/game-assets PresetEquipmentStrip）。 */
import type { LineupMemberSlot } from '@zaiji/game-assets';
import { PresetEquipmentStrip } from '@zaiji/game-assets';
import type { SoulRecord } from '../../../shared/types/account-types';
import type { TeamPreset } from '../../../shared/types/team-preset-types';
import { equipmentSummary } from '../model/preset-equipment';
import { presetHunlingName, type PresetHunling } from '../model/preset-hunling';
import type { PresetMember } from '../model/preset-members';

function sumSoulBonusSpeed(souls: readonly SoulRecord[]): number | null {
  if (souls.length === 0) return null;
  let total = 0;
  for (const soul of souls) {
    const main = Number(soul.baseAttrs?.speedAdditionVal ?? 0);
    const sub = Number(soul.randomAttrs?.speedAdditionVal ?? 0);
    if (Number.isFinite(main)) total += main;
    if (Number.isFinite(sub)) total += sub;
  }
  return Number(total.toFixed(2));
}

function formatSpiritAudit(hunling: PresetHunling | null): string | undefined {
  if (!hunling) return undefined;
  if (hunling.status === 'ready') {
    const rec = hunling.record;
    const lv = rec.lv == null ? '等级未读' : `${rec.lv}级`;
    const star = rec.star == null ? '星级未读' : `${rec.star}★`;
    return `${presetHunlingName(rec)} (${lv}·${star})`;
  }
  if (hunling.status === 'none') return '无需契灵';
  if (hunling.status === 'unread') return '契灵未读取';
  return '预设契灵已不在库存';
}

/** TeamPresetStripOverview 属性。 */
export interface TeamPresetStripOverviewProps {
  readonly teams: readonly TeamPreset[];
  readonly groupNames: ReadonlyMap<string, string>;
  readonly resolveMembers: (team: TeamPreset) => PresetMember[];
}

/** 渲染当前页队伍预设的独立御魂配速条与契灵四态校验摘要。 */
export function TeamPresetStripOverview({
  teams,
  groupNames,
  resolveMembers,
}: TeamPresetStripOverviewProps) {
  return (
    <section
      aria-label="预设配速与契灵核验总览"
      style={{ display: 'flex', flexDirection: 'column', gap: 10 }}
    >
      {teams.map((team) => {
        const members = resolveMembers(team);
        const onmyoji = members.find((m) => m.role === 'onmyoji') ?? null;
        const slots: LineupMemberSlot[] = members.map((m) => ({
          id: m.key,
          name: m.name,
          suitSummary: m.role === 'onmyoji' ? m.action : equipmentSummary(m),
          speed: m.role === 'onmyoji' ? 128 : sumSoulBonusSpeed(m.souls),
          avatarSrc: m.avatar,
        }));
        return (
          <PresetEquipmentStrip
            key={team.id}
            presetName={team.name || '未命名队伍'}
            groupName={groupNames.get(team.id)}
            spiritName={formatSpiritAudit(onmyoji?.hunling ?? null)}
            members={slots}
          />
        );
      })}
    </section>
  );
}
