/** @file 单窗设置中的游戏画面宽高与自定义坐标受控草稿字段（自由删改，不中途反弹）。 */
import { HelpTooltip, Input } from '@zaiji/ui';
import { settingHelpCopy } from '../model/setting-help-copy';
import { clientSizeLimits } from '../model/window-aspect';
import type { GeometryDrafts, GeometryFieldKey } from '../model/window-settings-draft';
import type { WindowProfile } from '../model/window-types';

export type { GeometryDrafts, GeometryFieldKey };

/** WindowGeometryFields 的输入契约。 */
interface WindowGeometryFieldsProps {
  /** 当前窗口配置。 */
  readonly profile: WindowProfile;
  /** 是否开启「保持游戏画面 16:9」联动。 */
  readonly fixedRatio: boolean;
  /** 是否处于自定义坐标排列模式。 */
  readonly custom: boolean;
  /** 关联底部生效说明的无障碍描述编号。 */
  readonly helpId: string;
  /** 当前输入草稿映射。 */
  readonly drafts: GeometryDrafts;
  /** 更新指定几何字段的本地草稿文本（不立即触发外层保存或强行钳制）。 */
  readonly onChangeField: (key: GeometryFieldKey, raw: string) => void;
}

/** 渲染单窗宽高（游戏内容区）及可选坐标输入组。
 * @param props 窗口配置、草稿状态与变更回调。
 * @returns 尺寸标题与输入框组。
 */
export function WindowGeometryFields({
  profile,
  fixedRatio,
  custom,
  helpId,
  drafts,
  onChangeField,
}: WindowGeometryFieldsProps) {
  /** minWidth 在 16:9 模式下收紧到 356 像素，确保联动高度不低于下限。 */
  const minWidth = fixedRatio ? clientSizeLimits.minRatioWidth : clientSizeLimits.minFreeWidth;
  return (
    <>
      <div className="multi-geometry-heading">
        <span>画面尺寸{custom ? '与坐标' : ''}</span>
        <HelpTooltip
          label={settingHelpCopy.windowGeometry.label}
          title={settingHelpCopy.windowGeometry.title}
          lines={settingHelpCopy.windowGeometry.lines}
        />
      </div>
      <label>
        宽度（像素）
        <Input
          type="number"
          inputMode="numeric"
          controlSize="sm"
          min={minWidth}
          max={clientSizeLimits.maxWidth}
          value={drafts.width ?? String(profile.width)}
          aria-describedby={helpId}
          onChange={(event) => onChangeField('width', event.target.value)}
        />
      </label>
      <label>
        高度（像素）
        <Input
          type="number"
          inputMode="numeric"
          controlSize="sm"
          min={clientSizeLimits.minHeight}
          max={clientSizeLimits.maxHeight}
          value={drafts.height ?? String(profile.height)}
          aria-describedby={helpId}
          onChange={(event) => onChangeField('height', event.target.value)}
        />
      </label>
      {custom && (
        <>
          <label>
            横坐标（像素）
            <Input
              type="number"
              inputMode="numeric"
              controlSize="sm"
              min={-16}
              max={32767}
              value={drafts.x ?? String(profile.x)}
              onChange={(event) => onChangeField('x', event.target.value)}
            />
          </label>
          <label>
            纵坐标（像素）
            <Input
              type="number"
              inputMode="numeric"
              controlSize="sm"
              min={0}
              max={32767}
              value={drafts.y ?? String(profile.y)}
              onChange={(event) => onChangeField('y', event.target.value)}
            />
          </label>
        </>
      )}
    </>
  );
}
