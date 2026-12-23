/** @file 将阴阳师与英杰实例、御灵和技能展示为立绘卡片。 */
import { memo, useMemo } from 'react';
import { SkillList } from '@zaiji/game-assets';
import { getRoleSkills } from '../../../shared/catalog/role-skill-details';
import { AssetImage } from '../../../shared/components/AssetImage';
import type { DataRow } from '../../../shared/types/account-types';

/** 阴阳师与英杰固定角色编号集合，避免渲染期重复创建数组扫描。 */
const ONMYOJI_IDS = new Set(['10', '11', '12', '13']);
const CHAMPION_IDS = new Set(['15', '16']);

/** RoleGrid 的输入与交互契约，各字段保留业务说明。 */
interface RoleGridProps {
  rows: DataRow[];
}

/**
 * 分组展示读取到的阴阳师与英杰，技能等级来自同一角色实例。
 * @param props 筛选后的角色记录。
 * @returns 按类别排列的角色卡片网格。
 */
export const RoleGrid = memo(function RoleGrid({ rows }: RoleGridProps) {
  /** groups 单遍将阴阳师、英杰与未知类别分组并缓存。 */
  const groups = useMemo(() => {
    const onmyoji: DataRow[] = [];
    const champions: DataRow[] = [];
    const other: DataRow[] = [];
    for (const row of rows) {
      const id = String(row.heroId);
      if (ONMYOJI_IDS.has(id)) onmyoji.push(row);
      else if (CHAMPION_IDS.has(id)) champions.push(row);
      else other.push(row);
    }
    return [
      { key: 'onmyoji', rows: onmyoji },
      { key: 'champions', rows: champions },
      { key: 'other', rows: other },
    ].filter((group) => group.rows.length > 0);
  }, [rows]);
  return (
    <div className="role-groups">
      {groups.map((group) => (
        <div className="role-grid" data-role-group={group.key} key={group.key}>
          {group.rows.map((row, index) => {
            /** roleId 与 image 用于关联游戏中的角色原始立绘。 */
            const roleId = String(row.heroId ?? '');
            const image =
              ONMYOJI_IDS.has(roleId) || CHAMPION_IDS.has(roleId)
                ? `/assets/roles/${roleId}.png`
                : null;
            const category = CHAMPION_IDS.has(roleId)
              ? '英杰'
              : ONMYOJI_IDS.has(roleId)
                ? '阴阳师'
                : '角色';
            const spiritName = typeof row.spiritName === 'string' ? row.spiritName : '未读取';
            const spiritLevel =
              typeof row.spiritLevel === 'number' ? `${row.spiritLevel}级` : '等级未读取';
            return (
              <article className="role-card" key={row.heroUid ?? `${roleId}-${index}`}>
                <div className="role-card-heading">
                  <div className="role-card-identity">
                    <span className="role-card-category">{category}</span>
                    <h3>{row.name ?? '未知角色'}</h3>
                    <dl>
                      <div>
                        <dt>等级</dt>
                        <dd>{typeof row.level === 'number' ? `${row.level}级` : '未读取'}</dd>
                      </div>
                      <div>
                        <dt>御灵</dt>
                        <dd>{spiritName}</dd>
                      </div>
                      <div>
                        <dt>御灵等级</dt>
                        <dd>{spiritLevel}</dd>
                      </div>
                    </dl>
                  </div>
                  {image ? (
                    <AssetImage
                      className="role-card-art"
                      src={image}
                      alt=""
                      loading="lazy"
                      decoding="async"
                    />
                  ) : (
                    <span className="role-card-art-placeholder">立绘未读取</span>
                  )}
                </div>
                <div className="role-card-skills">
                  <h4>技能</h4>
                  <SkillList
                    skills={
                      row.heroId != null
                        ? getRoleSkills({ heroId: row.heroId, skills: row.skills })
                        : null
                    }
                    emptyLabel={row.skills == null ? '技能未读取' : '无技能记录'}
                  />
                </div>
              </article>
            );
          })}
        </div>
      ))}
    </div>
  );
});
