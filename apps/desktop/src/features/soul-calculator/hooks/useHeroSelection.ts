/** @file 管理式神形态选择；支持角色最高实例同步、外部交接导入及恢复默认。 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { AccountSnapshot } from '../../../shared/types/account-types';
import { defaultHeroChoice, normalizeHeroSelection } from '../model/hero-defaults';
import { defaultHeroName } from '../model/hero-reference';
import type { HeroSelection } from '../model/hero-selection';

/** 连接账号与可手动调整的形态。@param account 当前角色快照。@returns 形态、来源、选择和恢复操作。 */
export function useHeroSelection(account?: AccountSnapshot | null) {
  /** choice 保存当前交互；previousAccount 只用于识别外部快照切换。 */
  const [choice, setChoice] = useState(() => defaultHeroChoice(defaultHeroName, account?.heroes));
  const previousAccount = useRef(account);
  useEffect(() => {
    if (previousAccount.current === account) return;
    previousAccount.current = account;
    setChoice((current) => defaultHeroChoice(current.selection.name, account?.heroes));
  }, [account]);

  /** 选择新式神时采用其持有默认；只改星级、等级时保留用户调整。@param change 本次变化的字段。 */
  const select = useCallback(
    (change: Partial<HeroSelection>): void => {
      setChoice((current) => {
        /** changingHero 同时处理重新选择同名式神，允许一键恢复该式神的持有默认。 */
        const changingHero = Object.hasOwn(change, 'name');
        const next = changingHero ? defaultHeroChoice(change.name ?? '', account?.heroes) : current;
        return {
          selection: normalizeHeroSelection({ ...next.selection, ...change }),
          source: changingHero ? next.source : 'custom',
        };
      });
    },
    [account?.heroes],
  );

  /** 直接应用完整形态（用于阵容配置交接导入）。@param selection 目标形态。 */
  const applySelection = useCallback((selection: HeroSelection): void => {
    setChoice({
      selection: normalizeHeroSelection(selection),
      source: 'custom',
    });
  }, []);

  /** 按当前账号所持最高实例重载当前式神。 */
  const loadFromAccount = useCallback((): void => {
    setChoice((current) => {
      const targetName = current.selection.name || defaultHeroName;
      return defaultHeroChoice(targetName, account?.heroes);
    });
  }, [account?.heroes]);

  /** 重载当前形态面板，不把手动星级等级重置为另一实例。 */
  const refresh = useCallback((): void => {
    setChoice((current) => ({ ...current, selection: { ...current.selection } }));
  }, []);

  return { ...choice, select, applySelection, loadFromAccount, refresh };
}
