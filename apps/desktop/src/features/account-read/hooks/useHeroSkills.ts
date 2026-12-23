/** @file 管理当前式神技能的加载与重试，忽略换页、筛选或卸载后的旧请求结果。 */
import { useEffect, useMemo, useState } from 'react';
import { getHeroSkills } from '../../../shared/catalog/skill-details';
import type { DisplaySkill, SkillHeroRow } from '../../../shared/catalog/skill-model';

/** 加载结果必须属于当前行的资料条件，避免切换时短暂展示上一式神技能。 */
interface SkillLoadState {
  /** 发起加载时的式神、技能等级和觉醒条件。 */
  request: SkillHeroRow;
  /** 加载中、成功或失败；失败与资料中确实没有记录分开处理。 */
  status: 'loading' | 'ready' | 'error';
  /** 已加载并选择的技能，空值仍表示没有可核实的记录。 */
  result: DisplaySkill[] | null;
}

/**
 * 读取一行式神的技能，复用分片缓存并防止旧请求覆盖新行。
 * @param row 当前式神的编号、持有状态、技能与觉醒标记。
 * @returns 加载状态、实际技能结果和失败后的重试操作。
 */
export function useHeroSkills(row: SkillHeroRow) {
  /** heroId、count、rarity、awake、skills 是影响展示的全部实际条件。 */
  const { heroId, count, rarity, awake, skills } = row;
  /** request 仅在条件变化时更新；父组件的普通渲染不会重新启动请求。 */
  const request = useMemo(
    () => ({ heroId, count, rarity, awake, skills }),
    [heroId, count, rarity, awake, skills],
  );
  /** state/setState 保存并更新资料结果；attempt/setAttempt 只触发用户要求的重试。 */
  const [state, setState] = useState<SkillLoadState>({ request, status: 'loading', result: null });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    /** active 限制本轮结果的使用范围，不取消其他行共享的分片请求。 */
    let active = true;
    setState({ request, status: 'loading', result: null });
    void getHeroSkills(request)
      .then((result) => {
        if (active) setState({ request, status: 'ready', result });
      })
      .catch(() => {
        if (active) setState({ request, status: 'error', result: null });
      });
    return () => {
      active = false;
    };
  }, [request, attempt]);

  /**
   * 重试当前式神资料，成功分片继续复用，失败分片重新导入。
   * @returns 无返回值。
   */
  function retry(): void {
    setAttempt((previous) => previous + 1);
  }

  /** current 隔离渲染与 Effect 之间的短暂切换，绝不展示上一行结果。 */
  const current: SkillLoadState =
    state.request === request ? state : { request, status: 'loading', result: null };
  return { status: current.status, skills: current.result, retry };
}
