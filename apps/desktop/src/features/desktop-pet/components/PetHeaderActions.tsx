/** @file 桌崽主页面顶部紧凑控制栏：委托 @zaiji/ui Button、StatusDot 与 Switch 呈现。 */
import { Button, StatusDot, Switch, UiIcon } from '@zaiji/ui';
import type { PetCharacter } from '../model/pet-catalog';
import {
  DEFAULT_PET_RENDER_PRECISION,
  type PetRenderPrecision,
} from '../model/pet-render-precision';
import { formatPetBytes } from './pet-display-format';
import { PetRenderPrecisionControl } from './PetRenderPrecisionControl';

/** PetHeaderActions 的输入与交互契约。 */
interface PetHeaderActionsProps {
  /** 桌宠窗口开关状态与操作。 */
  readonly petReady: boolean;
  readonly petEnabled: boolean;
  readonly petBusy: boolean;
  /** 本地已安装模型占用总字节数。 */
  readonly totalBytes: number;
  /** 当前已选中的桌崽角色配置，无选中时为 null。 */
  readonly activeCharacter: PetCharacter | null;
  /** 当前桌崽渲染精度档位，默认 `balanced`。 */
  readonly renderPrecision?: PetRenderPrecision;
  /** 渲染精度切换中状态。 */
  readonly renderPrecisionBusy?: boolean;
  /** 切换桌崽渲染精度回调。 */
  readonly onChangeRenderPrecision?: (next: PetRenderPrecision) => void;
  /** 切换桌宠开关回调。 */
  readonly onTogglePet: () => void;
  /** 打开当前桌崽 3D 详情弹框。 */
  readonly onOpenActiveDetail: () => void;
  /** 打开右键菜单设置弹框。 */
  readonly onOpenMenuSettings: () => void;
  /** 打开桌崽位置设置弹框。 */
  readonly onOpenPositionSettings: () => void;
  /** 打开本地空间与下载源弹框。 */
  readonly onOpenStorage: () => void;
}

/**
 * 在页头右侧紧凑排布桌崽高频控制入口，包含统一 4 档渲染精度与性能说明。
 * @param props 桌宠状态、精度设置、空间统计与弹框回调。
 * @returns 顶部控制栏节点。
 */
export function PetHeaderActions({
  petReady,
  petEnabled,
  petBusy,
  totalBytes,
  activeCharacter,
  renderPrecision = DEFAULT_PET_RENDER_PRECISION,
  renderPrecisionBusy = false,
  onChangeRenderPrecision,
  onTogglePet,
  onOpenActiveDetail,
  onOpenMenuSettings,
  onOpenPositionSettings,
  onOpenStorage,
}: PetHeaderActionsProps) {
  const switchLabel = !petReady
    ? '正在恢复'
    : petBusy
      ? '正在切换'
      : petEnabled
        ? '已开启'
        : '已关闭';

  return (
    <div className="pet-header-actions">
      {activeCharacter && (
        <Button
          size="sm"
          variant="secondary"
          className="pet-header-pill"
          onClick={onOpenActiveDetail}
          aria-label={`查看当前桌崽 ${activeCharacter.hero} 详情`}
        >
          <StatusDot tone={petEnabled ? 'success' : 'neutral'} />
          <span>当前：{activeCharacter.hero}</span>
        </Button>
      )}
      <Button
        size="sm"
        variant="secondary"
        leadingIcon={<UiIcon name="sliders" size="xs" />}
        onClick={onOpenMenuSettings}
      >
        右键菜单设置
      </Button>
      <Button
        size="sm"
        variant="secondary"
        leadingIcon={<UiIcon name="crosshair" size="xs" />}
        onClick={onOpenPositionSettings}
      >
        位置设置
      </Button>
      {onChangeRenderPrecision && (
        <PetRenderPrecisionControl
          value={renderPrecision}
          disabled={renderPrecisionBusy}
          onChange={onChangeRenderPrecision}
        />
      )}
      <Button
        size="sm"
        variant="secondary"
        leadingIcon={<UiIcon name="folder" size="xs" />}
        onClick={onOpenStorage}
      >
        本地空间 ({formatPetBytes(totalBytes)})
      </Button>
      <div className="pet-header-switch-group">
        <Switch
          checked={petEnabled}
          ariaLabel="桌宠开关"
          disabled={!petReady || petBusy}
          onChange={() => onTogglePet()}
        />
        <span id="pet-settings-state" role="status">
          {switchLabel}
        </span>
      </div>
    </div>
  );
}
