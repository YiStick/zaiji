/** @file 顶栏原地刷新当前角色按钮，复用 @zaiji/ui Button 与单角色重读弹窗避免频繁跳转数据档案页。 */
import { Button, UiIcon } from '@zaiji/ui';

/** 顶栏刷新按钮的禁用与触发契约。 */
interface TopbarRefreshButtonProps {
  /** 正在检测或读取游戏客户端时禁用，防止并发重复触发。 */
  readonly busy: boolean;
  /** 原地打开当前选中角色的单角色重读弹框。 */
  readonly onRefresh: () => void;
}

/**
 * 渲染顶栏紧凑「更新数据」按钮，样式三风格自适应。
 * @param props 忙碌状态与点击刷新回调。
 * @returns 带刷新图标的操作按钮。
 */
export function TopbarRefreshButton({ busy, onRefresh }: TopbarRefreshButtonProps) {
  return (
    <Button
      size="sm"
      variant="secondary"
      className="topbar-refresh-button"
      aria-label="更新当前角色数据"
      aria-haspopup="dialog"
      title="原地重新读取当前选中角色的最新数据"
      disabled={busy}
      loading={busy}
      leadingIcon={<UiIcon name="refresh" size="xs" />}
      onClick={onRefresh}
    >
      更新数据
    </Button>
  );
}
