/** @file 在 @zaiji/ui Popover 内展示御魂六个位置的真实主副属性，不补造缺失装备。 */
import { soulPosition } from '../../souls/souls';
import type { PresetMember } from '../model/preset-members';
import { equipmentPattern, equipmentSummary } from '../model/preset-equipment';
import { PresetEquipmentPiece } from './PresetEquipmentPiece';
import '../styles/preset-equipment-details.css';

/** 御魂浮层内容只接收当前成员资料。 */
interface PresetEquipmentTooltipProps {
  /** 当前成员的真实预设御魂。 */
  readonly member: PresetMember;
}

/** 展示六个号位。@param props 当前成员资料。@returns 不被卡片裁切的御魂详情内容。 */
export function PresetEquipmentTooltip({ member }: PresetEquipmentTooltipProps) {
  return (
    <div tabIndex={0} className="preset-equipment-tooltip">
      <strong>{member.name} · 御魂详情</strong>
      <p className="preset-equipment-source">预设御魂</p>
      <p className="preset-equipment-full-summary">
        {equipmentSummary(member)}
        {equipmentPattern(member) && `（${equipmentPattern(member)}）`}
      </p>
      {(!member.loadout || member.loadout.source === 'unknown' || member.loadout.uids === null) && (
        <p role="status">装备信息未读取，请重新读取账号。</p>
      )}
      <div className="preset-equipment-slots">
        {[1, 2, 3, 4, 5, 6].map((position) => {
          /** soul 按实际装备编号解码号位，不将数组下标当成位置。 */
          const soul = member.souls.find((item) => soulPosition(item.equipId) === position);
          return <PresetEquipmentPiece key={position} position={position} soul={soul} />;
        })}
      </div>
      {member.missingSouls > 0 && (
        <p role="status">有 {member.missingSouls} 件方案御魂未在本次库存中找到。</p>
      )}
      {member.souls.some((soul) => soulPosition(soul.equipId) === null) && (
        <p>包含位置未知的御魂，请在游戏资产中核对。</p>
      )}
    </div>
  );
}
