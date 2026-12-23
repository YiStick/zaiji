/** @file 桌崽屏幕位置设置弹框：复用 @zaiji/ui Dialog、Checkbox、Button 与 NoticeBanner 支持 5 点选位与记忆位置。 */
import { Button, Checkbox, Dialog, NoticeBanner } from '@zaiji/ui';
import { usePetPositionConfig } from '../hooks/usePetPositionConfig';
import { PET_POSITION_ANCHOR_OPTIONS, petPositionAnchorLabel } from '../model/pet-position-config';
import '../styles/pet-dialogs.css';
import '../styles/pet-position-dialog.css';

/** PetPositionDialog 的输入契约。 */
interface PetPositionDialogProps {
  /** 关闭位置设置弹框。 */
  readonly onClose: () => void;
}

/**
 * 展示桌崽位置设置面板，支持 5 点屏幕锚点实时移动与记忆上次关闭位置开关。
 * @param props 关闭回调。
 * @returns 位置设置弹框节点。
 */
export function PetPositionDialog({ onClose }: PetPositionDialogProps) {
  const { config, ready, saving, error, selectAnchor, setRememberLastPosition, reset } =
    usePetPositionConfig();
  const disabled = !ready || saving;
  const anchorText = petPositionAnchorLabel(config.anchor);
  const statusText =
    config.rememberLastPosition && config.lastPosition
      ? `当前快捷位置：${anchorText} · 已记忆上次坐标 (${config.lastPosition.x}, ${config.lastPosition.y})`
      : `当前快捷位置：${anchorText} · 下次打开将按快捷位置出现`;

  return (
    <Dialog
      open
      title="桌崽位置设置"
      onClose={onClose}
      footer={
        <>
          <span className="pet-settings-note">
            点选上方快捷位置会立即移动已开启的桌崽并同步保存。
          </span>
          <div className="pet-position-footer-actions">
            <Button size="sm" variant="secondary" disabled={disabled} onClick={() => void reset()}>
              恢复默认
            </Button>
            <Button size="sm" variant="ghost" onClick={onClose}>
              关闭
            </Button>
          </div>
        </>
      }
    >
      <div className="pet-position-section">
        <div className="pet-position-screen">
          <div className="pet-position-grid" role="radiogroup" aria-label="桌崽屏幕快捷位置">
            {PET_POSITION_ANCHOR_OPTIONS.map((option) => {
              const active = config.anchor === option.id;
              return (
                <Button
                  key={option.id}
                  size="sm"
                  variant="secondary"
                  role="radio"
                  aria-checked={active}
                  aria-label={option.label}
                  disabled={disabled}
                  className={`pet-position-anchor pet-position-anchor--${option.id}${active ? ' pet-position-anchor--active' : ''}`}
                  onClick={() => void selectAnchor(option.id)}
                >
                  {option.shortLabel}
                </Button>
              );
            })}
          </div>
          <div className="pet-position-taskbar" aria-hidden="true">
            任务栏区域（自动避让）
          </div>
        </div>

        <div className="pet-position-remember">
          <Checkbox
            className="pet-menu-toggle"
            checked={config.rememberLastPosition}
            disabled={disabled}
            label="记忆上次关闭的位置"
            onChange={(checked) => void setRememberLastPosition(checked)}
          />
          <p className="pet-dialog-note">
            拖动或关闭桌宠后，下次打开将从上次位置出现；点选上方快捷位置会立即定位并同步生效。
          </p>
          <p className="pet-position-status" role="status">
            {statusText}
          </p>
        </div>

        {error && <NoticeBanner tone="danger">{error}</NoticeBanner>}
      </div>
    </Dialog>
  );
}
