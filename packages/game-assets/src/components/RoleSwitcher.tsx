/** @file 顶栏当前角色切换器 RoleSwitcher，消费 @zaiji/ui ChoiceMenu/IconButton/Button 与 AccountRoleAvatar。 */
import { Button, ChoiceMenu, IconButton, type ChoiceOption } from "@zaiji/ui";
import { AccountRoleAvatar } from "./AccountRoleAvatar.tsx";

/** 顶栏角色切换项，扩展基础 ChoiceOption 并支持自动渲染小尺寸角色头像。 */
export interface RoleSwitcherOption extends ChoiceOption {
  /** 可选角色名称，未传入自定义 leading 时用于生成首字兜底。 */
  readonly avatarName?: string | null;
  /** 可选角色头像地址，由 AccountRoleAvatar 执行白名单校验。 */
  readonly avatarUrl?: string | null;
  /** 可选头像框本地路径（sm 尺寸默认不叠框）。 */
  readonly frameUrl?: string | null;
}

/** 顶栏一键主玩星标按钮的纯展示契约，仅由调用方传入状态与动作。 */
export interface RolePrimaryControl {
  /** 当前选中角色是否已设为主玩号。 */
  readonly isPrimary: boolean;
  /** 缺少稳定身份时禁用按钮，避免绑定临时进程编号。 */
  readonly disabled?: boolean;
  /** 禁用时的明确原因文案，用于悬停与无障碍提示。 */
  readonly disabledReason?: string;
  /** 点击切换当前角色的主玩状态。 */
  readonly onToggle: () => void;
}

/** RoleSwitcher 组件属性。 */
export interface RoleSwitcherProps {
  /** 可用角色，选项值在同一个切换器内唯一。 */
  readonly options: readonly RoleSwitcherOption[];
  /** 当前内部角色编号，尚未选择时为空。 */
  readonly value: string | null;
  /** 通知调用方切换角色。 */
  readonly onChange: (value: string) => void;
  /** 无角色档案时前往数据读取，由宿主负责页面导航。 */
  readonly onRead: () => void;
  /** 可选的一键主玩星标控制，仅在存在角色选项时展示。 */
  readonly primaryControl?: RolePrimaryControl;
  /** 可选附加外层类名。 */
  readonly className?: string;
}

/**
 * 生成顶栏主玩星标按钮的无障碍名称与提示文案。
 * @param control 主玩星标控制状态。
 * @returns 清晰表达当前状态或禁用原因的中文文案。
 */
function resolvePrimaryControlLabel(control: RolePrimaryControl): string {
  if (control.disabled) {
    return control.disabledReason ?? "当前角色缺少稳定身份，暂无法设为主玩号";
  }
  return control.isPrimary ? "已设为主玩号（点击取消）" : "设为主玩号";
}

/**
 * 渲染顶栏当前角色切换器（有角色时显示 ChoiceMenu + 可选主玩星标，空态提供读取数据入口）。
 * @param props 身份选项、当前值、切换回调与主玩星标配置。
 * @returns 顶栏角色切换分组容器。
 */
export function RoleSwitcher({
  options,
  value,
  onChange,
  onRead,
  primaryControl,
  className,
}: RoleSwitcherProps) {
  const menuOptions: ChoiceOption[] = options.map((option) => {
    if (option.leading !== undefined) return option;
    if (option.avatarName === undefined && option.avatarUrl === undefined) {
      return option;
    }
    return {
      ...option,
      leading: (
        <AccountRoleAvatar
          name={
            option.avatarName ??
            (typeof option.label === "string" ? option.label : undefined)
          }
          avatarUrl={option.avatarUrl}
          frameUrl={option.frameUrl}
          size="sm"
        />
      ),
    };
  });

  const selected = menuOptions.find((option) => option.value === value);
  const hasOptions = menuOptions.length > 0;
  const primaryLabel = primaryControl
    ? resolvePrimaryControlLabel(primaryControl)
    : "";

  return (
    <div
      className={className ? `role-switcher ${className}` : "role-switcher"}
      role="group"
      aria-label="当前角色"
      title={typeof selected?.label === "string" ? selected.label : undefined}
    >
      {hasOptions && <span className="role-switcher-label">当前角色</span>}
      {hasOptions ? (
        <>
          <ChoiceMenu
            className="role-switcher-menu"
            ariaLabel="切换角色"
            size="sm"
            options={menuOptions}
            value={value ?? ""}
            onChange={onChange}
          />
          {primaryControl && (
            <IconButton
              className={`role-primary-toggle${primaryControl.isPrimary ? " is-primary" : ""}`}
              label={primaryLabel}
              title={primaryLabel}
              variant="secondary"
              size="sm"
              shape="default"
              active={primaryControl.isPrimary}
              disabled={primaryControl.disabled}
              onClick={primaryControl.onToggle}
              customIcon={
                <svg
                  viewBox="0 0 24 24"
                  width="16"
                  height="16"
                  fill={primaryControl.isPrimary ? "currentColor" : "none"}
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <polygon points="12 2.5 14.95 8.48 21.55 9.44 16.77 14.1 17.9 20.68 12 17.57 6.1 20.68 7.23 14.1 2.45 9.44 9.05 8.48 12 2.5" />
                </svg>
              }
            />
          )}
        </>
      ) : (
        <Button variant="secondary" size="sm" onClick={onRead}>
          读取数据
        </Button>
      )}
    </div>
  );
}
