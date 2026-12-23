/** @file 多开账号的纯数据契约，模型与展示不依赖 React Hook 的内部返回类型。 */
import type { RoleIdentity } from '../../../shared/identity/role-identity';

/** 游戏读取器核对的角色，不以用户备注推断身份。 */
export type AccountRole = RoleIdentity;

/** 后端档案列表的单条记录。 */
export interface MultiAccount {
  /** 档案标识及玩家设置的备注。 */
  id: string;
  label: string;
  /** 首次读取前为空；旧核对记录不代表本次已登录。 */
  role: AccountRole | null;
  /** 当前是否仍有对应进程；窗口标识仅用于防止重复启动。 */
  running: boolean;
  window_id: string | null;
  /** 历史数据提供的待核对身份和专用绑定窗口；兼容早期档案。 */
  expected_role?: AccountRole | null;
  binding_window_id?: string | null;
  binding_verified?: boolean;
  /** 自动识别、一分钟提醒和窗口关闭的真实状态。 */
  binding_logged_in?: boolean;
  binding_closed?: boolean;
  binding_reminded?: boolean;
  binding_error?: string | null;
}
