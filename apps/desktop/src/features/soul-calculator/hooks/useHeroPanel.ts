/** @file 按当前角色选择的式神形态载入裸面板，隔离异步过期响应并允许手动覆盖。 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { AccountSnapshot } from '../../../shared/types/account-types';
import { blankPanel } from '../model/config';
import { normalizeHeroSelection } from '../model/hero-defaults';
import { heroReferences, loadHeroPanel, referencePanel } from '../model/hero-reference';
import type { PanelStats } from '../model/panel';
import type { HeroSelection } from '../model/hero-selection';
import { useHeroSelection } from './useHeroSelection';

/** 默认形态可直接读取轻量索引。@param selection 当前形态。@returns 精确默认面板或空。 */
function immediatePanel(selection: HeroSelection): PanelStats | null {
  /** reference 为当前式神；索引只代表六星 40 级的默认觉醒状态（SP/UR/N 统一按不可觉醒处理）。 */
  const reference = heroReferences.find((item) => item.name === selection.name);
  if (!reference) return null;
  const effectiveAwake = reference.canAwaken && selection.awake === 'awake';
  return selection.star === 6 && selection.level === 40 && effectiveAwake === reference.canAwaken
    ? referencePanel(reference)
    : null;
}

function selectionKey(sel: HeroSelection): string {
  return `${sel.name}:${sel.star}:${sel.level}:${sel.awake}`;
}

/** 管理式神裸面板。@param account 当前角色快照。@returns 形态、数据、加载状态及编辑操作。 */
export function useHeroPanel(account?: AccountSnapshot | null) {
  /** choice 负责形态及持有默认；base 保留实际参与计算的完整精度数据。 */
  const choice = useHeroSelection(account);
  const {
    selection,
    applySelection,
    select: rawSelect,
    loadFromAccount: rawLoad,
    refresh: rawRefresh,
  } = choice;
  /** pendingBase 绑定目标形态键，在 React StrictMode 双次执行下幂等保留导入裸面板，切形态或显式重选时自动失效。 */
  const pendingBase = useRef<{ readonly key: string; readonly base: PanelStats } | null>(null);
  const [base, setBase] = useState(() => immediatePanel(selection) ?? { ...blankPanel });
  /** loading 防止资料未就绪时提交；edited 标记当前面板被玩家覆盖。 */
  const [loading, setLoading] = useState(() => !!selection.name && !immediatePanel(selection));
  const [edited, setEdited] = useState(false);
  const [error, setError] = useState('');
  const hero = heroReferences.find((item) => item.name === selection.name);

  useEffect(() => {
    /** active 使快速切换时晚到的旧资料失效。 */
    let active = true;
    const currentKey = selectionKey(selection);
    if (pendingBase.current) {
      if (pendingBase.current.key === currentKey) {
        setBase({ ...pendingBase.current.base });
        setEdited(true);
        setError('');
        setLoading(false);
        return () => {
          active = false;
        };
      }
      pendingBase.current = null;
    }
    setEdited(false);
    setError('');
    const ready = immediatePanel(selection);
    if (!hero || ready) {
      setBase(ready ?? { ...blankPanel });
      setLoading(false);
      return () => {
        active = false;
      };
    }
    setLoading(true);
    setBase({ ...blankPanel });
    void loadHeroPanel(
      hero.id,
      selection.star,
      selection.level,
      hero.canAwaken && selection.awake === 'awake',
    )
      .then((panel) => {
        if (active) setBase(panel);
      })
      .catch(() => {
        if (active) setError('无法加载此形态的离线资料，请重试或手动填写。');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [hero, selection]);

  /** 手动覆盖当前裸面板，并立即清除此前的离线形态加载报错提示。 */
  const edit = useCallback((panel: PanelStats): void => {
    setBase(panel);
    setEdited(true);
    setError('');
  }, []);

  const select = useCallback(
    (...args: Parameters<typeof rawSelect>) => {
      pendingBase.current = null;
      rawSelect(...args);
    },
    [rawSelect],
  );

  const loadFromAccount = useCallback(() => {
    pendingBase.current = null;
    rawLoad();
  }, [rawLoad]);

  const restore = useCallback(() => {
    pendingBase.current = null;
    rawRefresh();
  }, [rawRefresh]);

  /** 外部交接导入形态与可选面板（无条件经 normalizeHeroSelection 归一化，与 applySelection 落库形态 100% 同构）。 */
  const applyExternal = useCallback(
    (next: HeroSelection, customBase?: PanelStats): void => {
      const normalized = normalizeHeroSelection(next);
      pendingBase.current = customBase
        ? { key: selectionKey(normalized), base: { ...customBase } }
        : null;
      applySelection(normalized);
    },
    [applySelection],
  );

  return {
    selection,
    source: choice.source,
    select,
    loadFromAccount,
    applyExternal,
    hero,
    base,
    edit,
    loading,
    edited,
    error,
    restore,
  };
}
