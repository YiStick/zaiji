/** @file 用套装图标、件数和独立号位属性展示御魂概要，完整名称供详情和读屏查看。 */
import { ShikigamiAvatar } from '@zaiji/game-assets';
import { equipmentPatternParts, equipmentSetItems } from '../model/preset-equipment-display';
import {
  equipmentMainAttributes,
  equipmentPattern,
  equipmentSummary,
} from '../model/preset-equipment';
import type { PresetMember } from '../model/preset-members';
import '../styles/preset-equipment-summary.css';

/** 摘要始终与同一成员及按钮的描述编号绑定。 */
interface PresetEquipmentSummaryProps {
  /** 成员的真实预设装备与读屏描述编号。 */
  readonly member: PresetMember;
  readonly id: string;
}

/** 展示图文概要。@param props 当前成员和描述编号。@returns 不拆断套装短标签及号位属性的摘要。 */
export function PresetEquipmentSummary({ member, id }: PresetEquipmentSummaryProps) {
  /** summary、pattern、sets 分别为完整语义、组合结构及可用的主要套装图标。 */
  const summary = equipmentSummary(member);
  const pattern = equipmentPattern(member);
  const sets = equipmentSetItems(member);
  /** attributes 与二、四、六号位一一对应，缺失值仍保留破折号。 */
  const attributes = equipmentMainAttributes(member).split('/');
  return (
    <>
      <span id={id} className="preset-equipment-description">
        {summary}。{pattern}。{sets.map((set) => `${set.name}${set.count}件。`).join('')}
        {attributes.map((value, index) => `${(index + 1) * 2}号位：${value}。`).join('')}
      </span>
      <span className="preset-equipment-summary" aria-hidden="true">
        {sets.length ? (
          <span className="preset-equipment-sets">
            {sets.map((set) => (
              <span className="preset-equipment-set" key={set.name}>
                <span className="preset-equipment-icon">
                  <ShikigamiAvatar src={set.icon} name={set.name} className="preset-suit-image" />
                  <span className="preset-equipment-count">{set.count}</span>
                </span>
                <span className="preset-equipment-set-name">{set.name}</span>
              </span>
            ))}
          </span>
        ) : (
          <strong className="preset-equipment-status">{summary}</strong>
        )}
        {pattern && (
          <span className="preset-equipment-pattern">
            {equipmentPatternParts(pattern).map((part) => (
              <span key={part}>{part}</span>
            ))}
          </span>
        )}
        <span className="preset-equipment-attributes">
          {attributes.map((value, index) => (
            <span className="preset-equipment-attribute" key={index}>
              <span className="preset-equipment-position">{(index + 1) * 2}</span>
              <span>{value}</span>
            </span>
          ))}
        </span>
      </span>
    </>
  );
}
