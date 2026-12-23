/** @file 选择目标显示器并允许重新扫描。 */
import { useId } from 'react';
import { Button, ChoiceMenu, type ChoiceOption } from '@zaiji/ui';
import type { useWindowLayout } from '../hooks/useWindowLayout';

/** 显示器选择器输入。 */
interface MonitorSelectProps {
  /** 启动期间固定目标显示器，断开仍由原生明确报错。 */ disabled?: boolean;
  /** 显示器状态与扫描操作。 */ screens: ReturnType<typeof useWindowLayout>['screens'];
}

/** 展示显示器选择。@param props 实测屏幕状态。@returns 选择控件。 */
export function MonitorSelect({ screens, disabled = false }: MonitorSelectProps) {
  const selectId = useId();
  const options: ChoiceOption[] = [];
  if (screens.monitors.length === 0) {
    options.push({ value: screens.monitorId, label: '未检测到显示器' });
  } else {
    if (!screens.monitor) {
      options.push({ value: screens.monitorId, label: '原显示器已断开，请重新选择' });
    }
    screens.monitors.forEach((monitor, index) => {
      /** 窄栏显示精简名称，保留主屏标识与实测分辨率。 */
      const number = monitor.id.match(/DISPLAY(\d+)$/i)?.[1] ?? index + 1;
      options.push({
        value: monitor.id,
        label: `${number}${monitor.primary ? ' · 主屏' : ''} · ${monitor.screen_width}×${monitor.screen_height}`,
      });
    });
  }
  return (
    <div className="multi-directory">
      <div className="multi-directory-field">
        <label htmlFor={selectId}>目标显示器</label>
        <ChoiceMenu
          id={selectId}
          ariaLabel="目标显示器"
          size="sm"
          className="multi-monitor-choice"
          disabled={disabled}
          value={screens.monitorId}
          options={options}
          onChange={screens.setMonitorId}
        />
      </div>
      <Button
        variant="secondary"
        size="sm"
        disabled={disabled}
        onClick={() => {
          void screens.refreshMonitors();
        }}
      >
        刷新屏幕
      </Button>
    </div>
  );
}
