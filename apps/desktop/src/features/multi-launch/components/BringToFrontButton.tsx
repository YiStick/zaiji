/** @file 可复用的游戏窗口一键前置按钮组件，复用 @zaiji/ui Button，供工作台与多开工具栏统一使用。 */
import { Button } from '@zaiji/ui';

/** BringToFrontButton 的展示与交互契约。 */
export interface BringToFrontButtonProps {
  /** 当前可前置的运行中窗口数量。 */
  readonly runningCount: number;
  /** 当前是否正忙于其他批量窗口任务。 */
  readonly busy?: boolean;
  /** 按钮展示文案，默认“前置窗口”。 */
  readonly label?: string;
  /** 可选目标方案名称，用于生成明确的无障碍标签与提示。 */
  readonly targetName?: string;
  /** 按钮尺寸规格：常规工具栏按钮或下拉菜单紧凑行按钮。 */
  readonly size?: 'default' | 'compact';
  /** 额外附加的样式类名。 */
  readonly className?: string;
  /** 点击按钮时触发的前置回调。 */
  readonly onBringToFront: () => void;
}

/**
 * 渲染统一风格的「一键前置」描边按钮，在无运行窗口或忙碌态自动禁用并给出中文提示。
 * @param props 运行数量、忙碌状态、文案规格与点击回调。
 * @returns 可访问的前置操作按钮。
 */
export function BringToFrontButton({
  runningCount,
  busy = false,
  label = '前置窗口',
  targetName,
  size = 'default',
  className,
  onBringToFront,
}: BringToFrontButtonProps) {
  /** disabled 在忙碌中或没有运行中窗口时禁用点击。 */
  const disabled = Boolean(busy) || runningCount <= 0;
  /** ariaLabel 附带方案名称以区分列表中的多个同名按钮。 */
  const ariaLabel = targetName ? `${label} ${targetName}` : label;
  /** tooltip 说明点击预期效果或当前禁用原因。 */
  const tooltip =
    runningCount > 0
      ? targetName
        ? `将「${targetName}」运行中的 ${runningCount} 个窗口提到前台`
        : `将 ${runningCount} 个运行中的窗口提到前台`
      : '没有运行中的窗口可前置';
  /** buttonClass 组合紧凑行按钮样式与外部附加类名。 */
  const buttonClass = [size === 'compact' ? 'wb-launcher-row-btn' : '', className]
    .filter(Boolean)
    .join(' ');

  return (
    <Button
      size="sm"
      variant="secondary"
      className={buttonClass || undefined}
      disabled={disabled}
      aria-label={ariaLabel}
      title={tooltip}
      onClick={onBringToFront}
    >
      {label}
    </Button>
  );
}
