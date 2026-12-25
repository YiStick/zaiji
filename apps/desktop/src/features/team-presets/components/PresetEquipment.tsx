/** @file 展示预设御魂概要，基于 @zaiji/ui Popover 与 Button 支持悬停、聚焦与点击查看六号位详情。 */
import { useId, useState } from 'react';
import { Button, Popover } from '@zaiji/ui';
import { equipmentSummary } from '../model/preset-equipment';
import type { PresetMember } from '../model/preset-members';
import { PresetEquipmentTooltip } from './PresetEquipmentTooltip';
import { PresetEquipmentSummary } from './PresetEquipmentSummary';

/** 装备摘要仅接收同一快照关联出的成员资料。 */
interface PresetEquipmentProps {
  /** 具体成员的御魂方案与来源。 */
  readonly member: PresetMember;
}

/** 展示套装并管理浮层。@param props 当前成员。@returns 套装文字与交互式详情。 */
export function PresetEquipment({ member }: PresetEquipmentProps) {
  /** open 控制御魂六号位详情浮层展开态。 */
  const [open, setOpen] = useState(false);
  const tooltipId = useId();
  /** descriptionId 始终提供完整套装名、件数和号位含义，不依赖悬停。 */
  const descriptionId = `${tooltipId}-summary`;
  /** 明确无预设装备时不显示属性占位或空详情入口。 */
  const summary = equipmentSummary(member);
  if (summary === '无御魂') {
    return (
      <div className="preset-equipment-empty">
        <strong>无御魂</strong>
      </div>
    );
  }
  return (
    <div className="preset-equipment">
      <Popover
        fullWidth
        open={open}
        onOpenChange={setOpen}
        triggerMode="hover"
        role="tooltip"
        placement="bottom"
        maxWidth={820}
        maxHeight={440}
        padding="none"
        dismissOnScroll
        id={tooltipId}
        className="preset-equipment-popover"
        trigger={
          <Button
            size="auto"
            variant="ghost"
            className="preset-equipment-trigger"
            aria-label={`查看${member.name}的御魂详情`}
            aria-describedby={open ? `${descriptionId} ${tooltipId}` : descriptionId}
            onKeyDown={(event) => {
              if (event.key === 'ArrowDown' && open) {
                event.preventDefault();
                document
                  .getElementById(tooltipId)
                  ?.querySelector<HTMLElement>('[tabindex="0"]')
                  ?.focus();
              }
            }}
            onClick={() => setOpen(true)}
          >
            <PresetEquipmentSummary member={member} id={descriptionId} />
          </Button>
        }
        content={<PresetEquipmentTooltip member={member} />}
      />
    </div>
  );
}
