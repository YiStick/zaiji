/** @file 用日期和副本交叉对照本周掉落，并附带极·逢魔 7 词条与周常速览条。 */
import type { SoulDropDaySchedule } from '@zaiji/game-assets';
import { SoulDropWeekStrip } from '@zaiji/game-assets';
import { Table, TableBody, TableCell, TableHead, TableHeaderCell, TableRow } from '@zaiji/ui';
import soulCatalog from '../../../shared/catalog/data/soul-catalog.json';
import type { CalendarDay, CalendarWeekday } from '../model/calendar-week';
import { soulDropGroups, soulDungeons } from '../model/soul-drops';
import '../styles/growth-calendar-week.css';

const WEEKDAY_NUM: Readonly<Record<CalendarWeekday, 1 | 2 | 3 | 4 | 5 | 6 | 7>> = {
  mon: 1,
  tue: 2,
  wed: 3,
  thu: 4,
  fri: 5,
  sat: 6,
  sun: 7,
};

/** 整周对照只依赖已计算的北京自然周。 */
interface SoulDropWeekProps {
  /** 当前周的日期。 */
  readonly days: readonly CalendarDay[];
  /** 今天的日期键，用于突出当天的概览。 */
  readonly today: string;
}

/** 并排展示周常速览条、极·逢魔词条及四个副本的整周掉落表。 */
export function SoulDropWeek({ days, today }: SoulDropWeekProps) {
  const stripDays: SoulDropDaySchedule[] = days.map((day) => {
    const orochiSuits = soulDropGroups('orochi', day.weekday)[0]?.suitIds ?? [];
    return {
      weekday: WEEKDAY_NUM[day.weekday],
      dayLabel: `${day.label} · ${day.monthDay}`,
      suits: orochiSuits.slice(0, 3).map((id) => soulCatalog[id]),
    };
  });
  const todayItem = days.find((d) => d.date === today);
  const activeWeekday = todayItem ? WEEKDAY_NUM[todayItem.weekday] : undefined;

  return (
    <div className="growth-calendar-week-stack">
      <SoulDropWeekStrip days={stripDays} activeWeekday={activeWeekday} />
      <div className="growth-calendar-week" role="region" aria-label="整周掉落对照" tabIndex={0}>
        <Table ariaLabel="四个副本的整周掉落" scrollable={false}>
          <TableHead>
            <TableRow>
              <TableHeaderCell scope="col">日期</TableHeaderCell>
              {soulDungeons.map(({ value, label }) => (
                <TableHeaderCell key={value} scope="col">
                  {label}
                </TableHeaderCell>
              ))}
            </TableRow>
          </TableHead>
          <TableBody>
            {days.map((day) => (
              <TableRow key={day.date} data-today={day.date === today}>
                <TableHeaderCell scope="row">
                  {day.label}
                  <time dateTime={day.date} aria-current={day.date === today ? 'date' : undefined}>
                    {day.monthDay}
                  </time>
                </TableHeaderCell>
                {soulDungeons.map(({ value }) => (
                  <TableCell key={value}>
                    <dl className="growth-calendar-summary">
                      {soulDropGroups(value, day.weekday).map((group) => (
                        <div key={group.title}>
                          <dt>{group.title}</dt>
                          <dd>
                            {group.suitIds.map((suitId) => soulCatalog[suitId]).join('、')}
                            {group.note && <small>{group.note}</small>}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
