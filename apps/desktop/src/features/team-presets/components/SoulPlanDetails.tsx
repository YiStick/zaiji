/** @file 展示方案的套装、队伍绑定及六个号位，按库存御魂编号确认属性和号位。 */
import { SectionHeader } from '@zaiji/ui';
import type { SoulRecord } from '../../../shared/types/account-types';
import { SoulPieceCard } from '../../souls/display';
import { soulPosition } from '../../souls/souls';
import type { SoulPlanEntry } from '../model/soul-plan-list';

/** 详情只展示选中的已保存配装及其库存关联。 */
interface SoulPlanDetailsProps {
  /** 当前方案及库存完整性。 */
  readonly plan: SoulPlanEntry;
  readonly inventoryRead: boolean;
}

/** 普通御魂的六个号位，按游戏界面顺序展示。 */
const positions = [1, 2, 3, 4, 5, 6] as const;

/** 展示方案详情。@param props 方案与库存状态。@returns 六个号位和可展开的队伍绑定。 */
export function SoulPlanDetails({ plan, inventoryRead }: SoulPlanDetailsProps) {
  /** slots 按御魂类型编号定位；未知或冲突的位置单独提示。 */
  const slots = new Map<number, SoulRecord>();
  for (const soul of plan.souls) {
    /** position 来自御魂自身的类型编号。 */
    const position = soulPosition(soul.equipId);
    if (position !== null && !slots.has(position)) slots.set(position, soul);
  }
  /** missing 和 unresolved 分别表示库存未关联和无法确认号位。 */
  const missing = plan.count - plan.souls.length;
  const unresolved = plan.souls.length - slots.size;
  const description = [
    `${plan.count} 件方案御魂`,
    plan.combination?.name,
    plan.combination?.pattern,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <article className="soul-plan-detail" aria-label="御魂方案详情">
      <SectionHeader title={plan.name} description={description} />
      {plan.bindings && plan.bindings.length > 0 && (
        <details className="soul-plan-bindings">
          <summary>队伍绑定 · {plan.bindings.length} 项</summary>
          <ul>
            {plan.bindings.map((binding, index) => (
              <li key={index}>{binding}</li>
            ))}
          </ul>
        </details>
      )}
      {plan.bindings?.length === 0 && <p className="soul-plan-unbound">未绑定队伍</p>}
      {missing > 0 && (
        <p className="soul-plan-warning">
          {inventoryRead
            ? `${missing} 件方案御魂未在本次库存中找到。`
            : `${missing} 件方案御魂等待完整库存记录。`}
        </p>
      )}
      {unresolved > 0 && <p className="soul-plan-warning">{unresolved} 件御魂的号位无法确认。</p>}
      <div className="soul-plan-slots">
        {positions.map((position) => {
          /** soul 仅在该号位已有实际御魂时显示属性详情。 */
          const soul = slots.get(position);
          return soul ? (
            <SoulPieceCard key={position} soul={soul} position={position} inlineRolls />
          ) : (
            <div className="soul-plan-empty-slot" key={position}>
              <span>{position}号位</span>
              <span>{missing + unresolved > 0 ? '暂无号位记录' : '未配置'}</span>
            </div>
          );
        })}
      </div>
    </article>
  );
}
