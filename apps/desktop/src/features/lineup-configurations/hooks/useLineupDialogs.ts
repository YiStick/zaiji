/**
 * @file 阵容配置四大弹窗（资产选择器、官方阵容码、预设/推荐导入、一图流导出）状态与回调 Hook。
 */
import { useCallback, useState } from 'react';
import type { AssetPickerKind } from '../components/LineupAssetPickerDialog';
import { isAiSkillValidForHero, normalizeHeroSkillLevels } from '../model/lineup-skill-meta';
import type { LineupVariant, OnmyojiSlotConfig, ShikigamiSlotConfig } from '../model/lineup-types';
import { loadHeroSkillMeta } from './useHeroSkillMeta';

/** 资产选择器弹窗上下文。 */
export interface PickerModalState {
  /** 资产类别、标题、当前值、槽位编号及写入字段目标。 */
  readonly kind: AssetPickerKind;
  readonly title: string;
  readonly currentValue: string | number | null;
  readonly slotId?: string;
  readonly target: 'mainHero' | 'subHero' | 'mainSet' | 'subSet' | 'thirdSet' | 'hunling';
}

/** 弹窗状态 Hook 入参。 */
interface UseLineupDialogsOptions {
  /** 当前文档编号、档位、槽位更新器、精确定位更新器、阴阳师更新器、档位更新器与提示函数。 */
  readonly activeDocId?: string;
  readonly activeVariant: LineupVariant;
  readonly updateSlot: (
    slotId: string,
    updater: (prev: ShikigamiSlotConfig) => ShikigamiSlotConfig,
  ) => void;
  readonly updateDocumentSlot?: (
    docId: string,
    variantId: string,
    slotId: string,
    updater: (prev: ShikigamiSlotConfig) => ShikigamiSlotConfig,
  ) => void;
  readonly updateOnmyoji: (updater: (prev: OnmyojiSlotConfig) => OnmyojiSlotConfig) => void;
  readonly updateActiveVariant: (updater: (prev: LineupVariant) => LineupVariant) => void;
  readonly showToast: (message: string) => void;
}

function sameSkills(left: readonly number[], right: readonly number[]): boolean {
  return left.length === right.length && left.every((val, idx) => val === right[idx]);
}

/**
 * 统一维护阵容配置四大模态框的打开状态及资产回写逻辑。
 * @param options 档位及写入回调。
 * @returns 弹窗状态与打开/应用回调。
 */
export function useLineupDialogs({
  activeDocId,
  activeVariant,
  updateSlot,
  updateDocumentSlot,
  updateOnmyoji,
  updateActiveVariant,
  showToast,
}: UseLineupDialogsOptions) {
  const [pickerState, setPickerState] = useState<PickerModalState | null>(null);
  const [codeModalTab, setCodeModalTab] = useState<'read' | 'generate' | null>(null);
  const [importModalTab, setImportModalTab] = useState<'presets' | 'recommendations' | null>(null);
  const [exportModalOpen, setExportModalOpen] = useState(false);

  const handleCopyText = useCallback(
    (text: string, label: string) => {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        void navigator.clipboard.writeText(text).catch(() => undefined);
      }
      showToast(`已复制${label}`);
    },
    [showToast],
  );

  const handleBindShortCode = useCallback(
    (shortCode: string) => {
      updateActiveVariant((variant) => ({ ...variant, officialShortCode: shortCode }));
      showToast(shortCode ? '已绑定官方短码到当前档位' : '已清除官方短码绑定');
    },
    [updateActiveVariant, showToast],
  );

  const openHeroPicker = useCallback(
    (slotId: string, target: 'mainHero' | 'subHero') => {
      const slot = activeVariant.slots.find((item) => item.id === slotId);
      setPickerState({
        kind: 'shikigami',
        title: target === 'mainHero' ? '选择出战式神（全图鉴稀有度筛选）' : '选择槽位替代式神',
        currentValue:
          target === 'mainHero' ? (slot?.heroId ?? null) : (slot?.substitutes[0] ?? null),
        slotId,
        target,
      });
    },
    [activeVariant.slots],
  );

  const openSoulPicker = useCallback(
    (slotId: string, target: 'mainSet' | 'subSet' | 'thirdSet') => {
      const slot = activeVariant.slots.find((item) => item.id === slotId);
      let currentValue: string | null = null;
      if (target === 'mainSet') currentValue = slot?.soul.mainSetId ?? null;
      else if (target === 'subSet') currentValue = slot?.soul.subSetId ?? null;
      else currentValue = slot?.soul.thirdSetId ?? null;
      setPickerState({
        kind: 'soul',
        title: '选择御魂套装（支持常规四件套与首领两件套）',
        currentValue,
        slotId,
        target,
      });
    },
    [activeVariant.slots],
  );

  const openHunlingPicker = useCallback(() => {
    setPickerState({
      kind: 'hunling',
      title: '选择推荐契灵',
      currentValue: activeVariant.onmyoji.hunlingId,
      target: 'hunling',
    });
  }, [activeVariant.onmyoji.hunlingId]);

  const applyPickedAsset = useCallback(
    (value: string) => {
      if (!pickerState) return;
      if (pickerState.target === 'hunling') {
        updateOnmyoji((prev) => ({ ...prev, hunlingId: Number(value) || null }));
        return;
      }
      if (!pickerState.slotId) return;
      if (pickerState.target === 'subHero') {
        const subId = Number(value);
        updateSlot(pickerState.slotId, (prev) => ({ ...prev, substitutes: subId ? [subId] : [] }));
        return;
      }
      if (pickerState.target !== 'mainHero') {
        const soulField =
          pickerState.target === 'mainSet'
            ? 'mainSetId'
            : pickerState.target === 'subSet'
              ? 'subSetId'
              : 'thirdSetId';
        updateSlot(pickerState.slotId, (prev) => ({
          ...prev,
          soul: { ...prev.soul, [soulField]: value },
        }));
        return;
      }
      const nextHeroId = Number(value) || null;
      const targetSlotId = pickerState.slotId;
      const targetVariantId = activeVariant.id;
      const targetDocId = activeDocId;
      const targetSlot = activeVariant.slots.find((item) => item.id === targetSlotId);
      const currentAwake = targetSlot?.awake ?? true;
      const initialSkills = [...(targetSlot?.skills ?? [])];
      updateSlot(targetSlotId, (prev) => ({ ...prev, heroId: nextHeroId }));
      if (nextHeroId === null) return;
      void loadHeroSkillMeta(nextHeroId, currentAwake)
        .then((skillSlots) => {
          if (skillSlots.length === 0) return;
          const applyMeta = (prev: ShikigamiSlotConfig): ShikigamiSlotConfig =>
            prev.heroId !== nextHeroId ||
            prev.awake !== currentAwake ||
            !sameSkills(prev.skills, initialSkills)
              ? prev
              : {
                  ...prev,
                  skills: normalizeHeroSkillLevels(prev.skills, skillSlots),
                  aiSkill: isAiSkillValidForHero(prev.aiSkill, skillSlots) ? prev.aiSkill : 'auto',
                };
          if (targetDocId && updateDocumentSlot) {
            updateDocumentSlot(targetDocId, targetVariantId, targetSlotId, applyMeta);
          } else {
            updateSlot(targetSlotId, applyMeta);
          }
        })
        .catch(() => undefined);
    },
    [
      activeDocId,
      activeVariant.id,
      activeVariant.slots,
      pickerState,
      updateDocumentSlot,
      updateOnmyoji,
      updateSlot,
    ],
  );

  return {
    pickerState,
    setPickerState,
    codeModalTab,
    setCodeModalTab,
    importModalTab,
    setImportModalTab,
    exportModalOpen,
    setExportModalOpen,
    handleCopyText,
    handleBindShortCode,
    openHeroPicker,
    openSoulPicker,
    openHunlingPicker,
    applyPickedAsset,
  };
}
