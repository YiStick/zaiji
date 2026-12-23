/** @file 展示式神技能，按需加载技能参考资料。 */
import { SkillList } from '@zaiji/game-assets';
import { Button } from '@zaiji/ui';
import type { SkillHeroRow } from '../../../shared/catalog/skill-model';
import { useHeroSkills } from '../hooks/useHeroSkills';

/** HeroSkillCell 的输入与交互契约，各字段保留业务说明。 */
interface HeroSkillCellProps {
  /** 当前式神的汇总数据。 */ row: SkillHeroRow;
}

/**
 * 根据式神汇总数据选择技能资料并渲染。
 * @param props 式神汇总行。
 * @returns 技能列表或资料缺失提示。
 */
export function HeroSkillCell({ row }: HeroSkillCellProps) {
  /** load 是本行资料的加载状态及失败重试，不把导入失败显示为没有技能。 */
  const load = useHeroSkills(row);
  if (load.status === 'loading') return <span role="status">加载技能资料…</span>;
  if (load.status === 'error')
    return (
      <span role="alert">
        技能资料加载失败。{' '}
        <Button size="xs" variant="secondary" className="outline" onClick={load.retry}>
          重试加载技能资料
        </Button>
      </span>
    );
  return (
    <SkillList
      skills={load.skills}
      emptyLabel={row.rarity === '素材' ? '无技能' : row.count ? '无技能记录' : '资料缺失'}
    />
  );
}
