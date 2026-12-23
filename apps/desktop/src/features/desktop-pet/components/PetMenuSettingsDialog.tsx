/** @file 桌宠右键菜单自定义设置弹框，复用 @zaiji/ui Dialog、Checkbox、Button 与 NoticeBanner 支持显隐、排序与跨窗同步。 */
import { Button, Checkbox, Dialog, NoticeBanner } from '@zaiji/ui';
import { usePetMenuConfig } from '../hooks/usePetMenuConfig';
import '../styles/pet-dialogs.css';

/** PetMenuSettingsDialog 的输入契约。 */
interface PetMenuSettingsDialogProps {
  /** 关闭设置弹框。 */
  readonly onClose: () => void;
}

/**
 * 展示桌宠右键菜单项自定义面板，修改即时落盘并同步至独立桌宠窗口。
 * @param props 关闭回调。
 * @returns 右键菜单设置弹框。
 */
export function PetMenuSettingsDialog({ onClose }: PetMenuSettingsDialogProps) {
  /** menuConfig 管理持久化菜单顺序、显隐开关与跨窗口通知。 */
  const { items, visibleItems, saving, error, toggleItem, moveItem, reset } = usePetMenuConfig();

  return (
    <Dialog
      open
      title="右键菜单设置"
      closeLabel="关闭"
      onClose={onClose}
      footer={
        <>
          <span className="pet-settings-note">修改会实时同步至桌面宠右键菜单。</span>
          <Button size="sm" variant="secondary" disabled={saving} onClick={() => void reset()}>
            恢复默认
          </Button>
        </>
      }
    >
      <ul className="pet-menu-settings-list" aria-label="右键菜单条目列表">
        {items.map((item, index) => {
          /** lastVisible 防止用户关闭全部条目导致无法操作右键菜单。 */
          const lastVisible = item.visible && visibleItems.length <= 1;
          return (
            <li key={item.id} className="pet-menu-settings-row">
              <Checkbox
                className="pet-menu-toggle"
                checked={item.visible}
                disabled={saving || lastVisible}
                label={item.label}
                onChange={(checked) => void toggleItem(item.id, checked)}
              />
              <div className="pet-menu-order">
                <Button
                  size="sm"
                  variant="ghost"
                  aria-label={`上移 ${item.label}`}
                  disabled={saving || index === 0}
                  onClick={() => void moveItem(item.id, 'up')}
                >
                  上移
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  aria-label={`下移 ${item.label}`}
                  disabled={saving || index === items.length - 1}
                  onClick={() => void moveItem(item.id, 'down')}
                >
                  下移
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
      {error && (
        <div style={{ marginTop: 12 }}>
          <NoticeBanner tone="danger">{error}</NoticeBanner>
        </div>
      )}
    </Dialog>
  );
}
