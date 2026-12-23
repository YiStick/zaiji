/** @file 三大板块详情抽屉载荷适配器与御魂库跨页跳转辅助函数。 */
import { formatDisplayNumber } from '../../../shared/number-format';
import type { AccountReadState } from '../../account-read/overview';
import type { InspectLoadoutTarget } from '../hooks/useSoulAnalysisTypes';
import type { SpeedSetResult, SpeedSolveModes } from '../model/speed-types';
import type { UpgradeTargetMode } from '../model/upgrade-advisor-types';
import type { SoulLibraryJumpTarget } from './LoadoutDetailDrawer';
import type { PveInspectPayload } from './pve-display-format';
import type { RadarInspectPayload } from './RadarSection';

/** 雷达 11 维轴到「去提升」主属性模式及关注副属性键的精确映射。 */
const RADAR_AXIS_UPGRADE: Readonly<
  Record<RadarInspectPayload['axisId'], { mode: UpgradeTargetMode; focusKeys: readonly string[] }>
> = {
  speed: { mode: 'speed', focusKeys: ['speedAdditionVal'] },
  spd_hit: { mode: 'hit', focusKeys: ['debuffEnhance', 'speedAdditionVal'] },
  spd_res: { mode: 'resist', focusKeys: ['debuffResist', 'speedAdditionVal'] },
  atk_cdmg: {
    mode: 'atk_crit',
    focusKeys: ['attackAdditionRate', 'critRateAdditionVal', 'critPowerAdditionVal'],
  },
  spd_atk_crit: {
    mode: 'spd_atk_crit',
    focusKeys: [
      'attackAdditionRate',
      'critRateAdditionVal',
      'critPowerAdditionVal',
      'speedAdditionVal',
    ],
  },
  pure_atk: { mode: 'pure_atk', focusKeys: ['attackAdditionRate'] },
  def_cdmg: {
    mode: 'def_crit',
    focusKeys: ['defenseAdditionRate', 'critRateAdditionVal', 'critPowerAdditionVal'],
  },
  hp_cdmg: {
    mode: 'hp_crit',
    focusKeys: ['maxHpAdditionRate', 'critRateAdditionVal', 'critPowerAdditionVal'],
  },
  pure_cdmg: { mode: 'pure_cdmg', focusKeys: ['critPowerAdditionVal'] },
  single_stat: { mode: 'hp', focusKeys: ['maxHpAdditionRate', 'defenseAdditionRate'] },
  thickness: { mode: 'hp', focusKeys: ['maxHpAdditionRate', 'defenseAdditionRate'] },
};

/** 将板块一单张一速卡片转换为通用详情/去提升抽屉载荷。 */
export function adaptSpeedInspect(
  item: SpeedSetResult,
  digits: number,
  offenseMode?: SpeedSolveModes['offenseMode'],
): InspectLoadoutTarget {
  const speedText =
    item.soulSpeed !== null ? `御魂速度 +${formatDisplayNumber(item.soulSpeed, digits)}` : '未成套';
  const extraText =
    item.extraStatLabel && item.extraStatValue !== null
      ? ` · ${item.extraStatLabel} ${formatDisplayNumber(item.extraStatValue * 100, 1)}%`
      : '';
  const gapText =
    item.nextIntegerTarget !== null && item.gapToNextInteger !== null
      ? `距 +${item.nextIntegerTarget} 差 ${formatDisplayNumber(item.gapToNextInteger, digits)}`
      : '待补齐';
  const focusKeys = ['speedAdditionVal'];
  let mode: UpgradeTargetMode = 'speed';
  if (item.category === 'hit' || item.id === 'hit-scatter') {
    focusKeys.push('debuffEnhance');
    mode = 'hit';
  } else if (item.category === 'resist' || item.id === 'resist-scatter') {
    focusKeys.push('debuffResist');
    mode = 'resist';
  } else if (
    item.category === 'offense' &&
    (offenseMode === 'full_crit' || Boolean(item.extraStatLabel))
  ) {
    focusKeys.push('critRateAdditionVal', 'critPowerAdditionVal', 'attackAdditionRate');
    mode = 'spd_atk_crit';
  }
  return {
    title: item.resolvedSuitName ? `${item.label}（${item.resolvedSuitName}）` : item.label,
    metricSummary: `${speedText}${extraText}`,
    statusText: item.status === 'ready' ? gapText : '未成套',
    statusTone: item.status === 'ready' ? 'info' : 'warning',
    note: item.note,
    pieces: item.pieces.map((piece) => piece.soul),
    initialMode: 'view',
    upgradeInput: {
      targetId: `speed:${item.id}`,
      targetLabel: `一速 · ${item.label}`,
      pieces: item.pieces.map((piece) => piece.soul),
      focusKeys,
      mode,
      preferredSuitIds: item.resolvedSuitId ? [item.resolvedSuitId] : undefined,
      gapValue: item.gapToNextInteger,
    },
  };
}

/** 将板块二 PVE 格子、速度输出或辅助方案载荷适配为统一抽屉目标。 */
export function adaptPveInspect(payload: PveInspectPayload): InspectLoadoutTarget {
  return {
    title: payload.title,
    metricSummary: payload.metricSummary,
    statusText: payload.statusText,
    statusTone: payload.statusTone,
    note: payload.note,
    pieces: payload.pieces,
    initialMode: payload.mode,
    upgradeInput: {
      targetId: payload.targetId,
      targetLabel: payload.title,
      pieces: payload.pieces,
      focusKeys:
        payload.focusKeys && payload.focusKeys.length > 0
          ? payload.focusKeys
          : ['critRateAdditionVal', 'critPowerAdditionVal', 'attackAdditionRate'],
      mode: payload.targetMode,
      allowedMainAttrsBySlot: payload.allowedMainAttrsBySlot,
      allowedInnateAttrs: payload.allowedInnateAttrs,
      preferredSuitIds: payload.focusSuitId ? [payload.focusSuitId] : undefined,
    },
  };
}

/** 将板块三雷达顶点查看载荷适配为统一抽屉目标。 */
export function adaptRadarInspect(payload: RadarInspectPayload): InspectLoadoutTarget {
  const cfg = RADAR_AXIS_UPGRADE[payload.axisId];
  return {
    title: payload.title,
    metricSummary: payload.metricSummary,
    statusText: payload.statusText,
    statusTone: payload.statusTone,
    note: payload.note,
    pieces: payload.pieces,
    initialMode: 'view',
    upgradeInput: {
      targetId: `radar:${payload.suitId}:${payload.axisId}`,
      targetLabel: payload.title,
      pieces: payload.pieces,
      focusKeys: cfg.focusKeys,
      mode: cfg.mode,
      preferredSuitIds: payload.suitId ? [payload.suitId] : undefined,
    },
  };
}

/**
 * 携带套装、号位与精准强化等级筛选一键跳转至「游戏资产 → 御魂库」。
 * @param account 应用顶层共享账号读取状态。
 * @param target 跳转筛选目标。
 * @param onOpenSection 应用导航切换回调。
 */
export function applySoulLibraryJump(
  account: AccountReadState,
  target: SoulLibraryJumpTarget,
  onOpenSection: (section: string) => void,
): void {
  account.selectTab('souls');
  if (target.suitId) account.setSoulSuit(target.suitId);
  if (target.position && target.position >= 1 && target.position <= 6) {
    account.setPosition(`${target.position}号位`);
  }
  if (typeof target.level === 'number' && target.level >= 0 && target.level <= 15) {
    account.setSoulLevel(String(target.level));
  }
  onOpenSection('game-assets');
}
