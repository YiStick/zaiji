/** @file 同时展示所选星期的四个副本，按难度列出御魂和周末规则。 */
import { useId } from 'react';
import soulCatalog from '../../../shared/catalog/data/soul-catalog.json';
import { SoulIcon } from '../../souls/display';
import type { CalendarWeekday } from '../model/calendar-week';
import { soulDropGroups, soulDungeons } from '../model/soul-drops';
import type { SoulDropGroup } from '../model/soul-drops';

/** 四个副本都使用同一个星期查询轮换。 */
interface SoulDropCardsProps {
  /** 已按北京时间换算的星期。 */
  readonly weekday: CalendarWeekday;
}

/** 列出当天所有副本。@param props 所选星期。@returns 带副本标题、套装图标和掉落说明的卡片。 */
export function SoulDropCards({ weekday }: SoulDropCardsProps) {
  /** titlePrefix 将四个可访问区块名称与各自副本标题关联起来。 */
  const titlePrefix = useId();
  return (
    <div className="growth-calendar-dungeons">
      {soulDungeons.map(({ value, label }) => {
        /** titleId 标识该副本区块，不随所选日期改变。 */
        const titleId = titlePrefix + '-' + value;
        return (
          <section
            key={value}
            className="growth-calendar-dungeon"
            data-dungeon={value}
            aria-labelledby={titleId}
          >
            <h3 id={titleId}>{label}</h3>
            <div className="growth-calendar-drop-groups">
              {soulDropGroups(value, weekday).map((group) => (
                <SoulDropRow key={group.title} group={group} />
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}

/** 显示单个难度的掉落。@param props 对应层数、卡种和说明。@returns 有标题的御魂列表。 */
function SoulDropRow({ group }: { readonly group: SoulDropGroup }) {
  return (
    <div className="growth-calendar-drop-row">
      <div className="growth-calendar-drop-label">
        <h4>{group.title}</h4>
        <span>{group.kind}</span>
      </div>
      <div className="growth-calendar-drop-items">
        {group.suitIds.length > 0 && (
          <ul className="growth-calendar-sets" role="list">
            {group.suitIds.map((suitId) => (
              <li key={suitId} className="growth-calendar-set">
                <span aria-hidden="true">
                  <SoulIcon name={soulCatalog[suitId]} src={'/assets/souls/' + suitId + '.png'} />
                </span>
                {soulCatalog[suitId]}
              </li>
            ))}
          </ul>
        )}
        {group.note && <p className="growth-calendar-pool-note">{group.note}</p>}
      </div>
    </div>
  );
}
