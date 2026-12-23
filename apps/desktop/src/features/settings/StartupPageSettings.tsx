/** @file 提供客户端启动页设置，支持自动智能推荐与显式指定启动页面。 */
import { useState } from 'react';
import { Button, ChoiceMenu, NoticeBanner, SectionHeader, type ChoiceOption } from '@zaiji/ui';
import { GeneralBehaviorSettings } from './GeneralBehaviorSettings';
import {
  isStartupPagePreference,
  startupPageOptions,
  type StartupPagePreference,
} from './startup-page-store';
import { useStartupPage } from './useStartupPage';
import './startup-page-settings.css';

/** 启动页下拉选项列表，首项为智能自动推荐，其余为稳定页面名称。 */
const menuOptions: ChoiceOption[] = [
  {
    value: 'auto',
    label: '自动（推荐：新用户默认多开窗口，配置方案后默认工作台）',
  },
  ...startupPageOptions.map((item) => ({
    value: item.id,
    label: item.label,
  })),
];

/**
 * 渲染启动页设置区块，收口全部启动页偏好配置。
 * @returns 启动页设置卡片。
 */
export function StartupPageSettings() {
  /** preference 与 effectivePage 随外部存储同步，status/error 仅记录本次保存反馈。 */
  const { preference, effectivePage, selectPreference } = useStartupPage();
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const effectiveOption =
    startupPageOptions.find((item) => item.id === effectivePage) ?? startupPageOptions[0];

  /**
   * 校验并保存用户选中的启动页偏好。
   * @param next 下拉菜单返回的偏好标识。
   * @returns 无返回值。
   */
  function handleChange(next: string): void {
    if (!isStartupPagePreference(next)) return;
    /** saved 标记是否成功提交至客户端设置通道。 */
    const saved = selectPreference(next);
    if (saved) {
      setError('');
      if (next === 'auto') {
        setStatus('已恢复为自动推荐，新用户默认进入多开窗口，配置方案后默认进入工作台。');
      } else {
        const target = startupPageOptions.find((item) => item.id === next);
        setStatus(`已将启动页固定为「${target?.label ?? next}」，下次启动客户端生效。`);
      }
    } else {
      setStatus('');
      setError('启动页设置保存失败，请稍后重试。');
    }
  }

  /** 将启动页恢复为智能自动推荐。@param target 目标偏好。@returns 无返回值。 */
  function applyPreference(target: StartupPagePreference): void {
    handleChange(target);
  }

  return (
    <section
      className="panel settings-section startup-page-settings"
      aria-labelledby="startup-page-settings-title"
    >
      <SectionHeader
        id="startup-page-settings-title"
        title="启动与常规"
        description="管理打开默认页面、是否跟随系统启动以及点击关闭按钮时的默认行为。"
        actions={
          preference !== 'auto' ? (
            <Button size="sm" variant="secondary" onClick={() => applyPreference('auto')}>
              恢复自动推荐
            </Button>
          ) : undefined
        }
      />
      <div className="startup-page-field">
        <span className="startup-page-label" id="startup-page-select-label">
          默认打开页面
        </span>
        <div className="startup-page-control">
          <ChoiceMenu
            options={menuOptions}
            value={preference}
            ariaLabel="客户端启动页"
            onChange={handleChange}
          />
        </div>
        {status && (
          <span className="startup-page-status" role="status">
            {status}
          </span>
        )}
      </div>
      <p className="startup-page-hint">
        {preference === 'auto'
          ? `自动模式：未配置多开方案时默认进入「多开窗口」，配置方案后默认进入「工作台」。当前生效启动页：${effectiveOption.label}。`
          : `已固定进入「${effectiveOption.label}」：${effectiveOption.description}`}
      </p>
      {error && <NoticeBanner tone="danger">{error}</NoticeBanner>}
      <GeneralBehaviorSettings />
    </section>
  );
}
