/** @file 读写托管窗口的「游戏纯享模式」（无标题栏无边框）偏好并展示状态与重试反馈。 */
import { useState } from 'react';
import { Button } from '@zaiji/ui';
import { usePureMode } from '../hooks/usePureMode';
import { settingHelpCopy } from '../model/setting-help-copy';
import { SettingOptionLabel } from './SettingOptionLabel';

/** 显示游戏纯享模式复选框、问号说明及错误重试反馈。
 * @returns 游戏纯享模式设置项与状态提示。
 */
export function WindowPureMode() {
  /** pureMode 等来自全局外部仓库，切换后多开页预览与工作台同步刷新。 */
  const { pureMode, pending, error, available, setPureMode } = usePureMode();
  /** retryTarget 记录最近一次尝试切换的目标值，便于失败后直接重试原操作。 */
  const [retryTarget, setRetryTarget] = useState<boolean>(true);

  /** 提交纯享模式切换并记住目标状态，便于失败重试。
   * @param next 目标开关状态。
   * @returns 异步切换任务。
   */
  async function handleToggle(next: boolean): Promise<void> {
    setRetryTarget(next);
    await setPureMode(next);
  }

  return (
    <>
      <SettingOptionLabel
        text="游戏纯享模式"
        checked={pureMode}
        disabled={!available || pending}
        onChange={(checked) => void handleToggle(checked)}
        help={settingHelpCopy.pureMode}
      />
      {!available && <p className="multi-size-lock-feedback">打开崽记桌面端可开启游戏纯享模式。</p>}
      {available && pureMode && !error && (
        <p className="multi-size-lock-feedback">
          已开启游戏纯享模式：已隐藏标题栏与边框，请使用「窗口排列」统一移动和排布窗口。
        </p>
      )}
      {error && (
        <div className="multi-size-lock-feedback multi-actions">
          <span role="alert">{error}</span>
          <Button
            variant="secondary"
            size="sm"
            disabled={pending}
            onClick={() => void handleToggle(retryTarget)}
          >
            重试
          </Button>
        </div>
      )}
    </>
  );
}
