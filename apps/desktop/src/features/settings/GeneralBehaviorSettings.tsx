/** @file 常规行为子区块：承载 Windows 开机自动启动（默认关闭）与关闭主窗口默认动作设置。 */
import { invoke } from '@tauri-apps/api/core';
import { useEffect, useState } from 'react';
import { ChoiceMenu, NoticeBanner, Switch, type ChoiceOption } from '@zaiji/ui';
import { closeBehaviorOptions, isCloseBehavior, useCloseBehavior } from './close-behavior-store';

/** 关闭行为下拉选项列表。 */
const closeMenuOptions: ChoiceOption[] = closeBehaviorOptions.map((item) => ({
  value: item.value,
  label: item.label,
}));

/**
 * 渲染开机自启与关闭窗口行为配置，嵌入设置页「启动与常规」卡片。
 * @returns 常规系统行为配置区块。
 */
export function GeneralBehaviorSettings() {
  const { behavior, selectBehavior } = useCloseBehavior();
  const [closeStatus, setCloseStatus] = useState('');
  const [closeError, setCloseError] = useState('');

  /** autostartEnabled 为真实注册表状态，loading 为首次查询或写入中的忙碌态。 */
  const [autostartEnabled, setAutostartEnabled] = useState(false);
  const [autostartLoading, setAutostartLoading] = useState(true);
  const [autostartStatus, setAutostartStatus] = useState('');
  const [autostartError, setAutostartError] = useState('');

  useEffect(() => {
    let cancelled = false;
    void invoke<boolean>('get_autostart_enabled')
      .then((enabled) => {
        if (cancelled) return;
        setAutostartEnabled(Boolean(enabled));
        setAutostartError('');
      })
      .catch(() => {
        if (cancelled) return;
        setAutostartEnabled(false);
      })
      .finally(() => {
        if (!cancelled) setAutostartLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  /**
   * 切换 Windows 开机自动启动，按后端真实回读结果更新开关状态。
   * @param next 用户期望切换到的开关状态。
   * @returns 异步提交任务。
   */
  async function handleAutostartChange(next: boolean): Promise<void> {
    if (autostartLoading) return;
    setAutostartLoading(true);
    setAutostartError('');
    setAutostartStatus('');
    try {
      const actual = await invoke<boolean>('set_autostart_enabled', { enabled: next });
      const resolved = Boolean(actual);
      setAutostartEnabled(resolved);
      setAutostartStatus(
        resolved ? '已开启跟随系统启动，下次开机登录后自动启动崽记。' : '已关闭跟随系统启动。',
      );
    } catch (reason: unknown) {
      setAutostartError(`开机自启设置失败：${String(reason)}`);
    } finally {
      setAutostartLoading(false);
    }
  }

  /**
   * 保存关闭主窗口默认动作。
   * @param next 下拉菜单选中的关闭行为值。
   * @returns 无返回值。
   */
  function handleCloseBehaviorChange(next: string): void {
    if (!isCloseBehavior(next)) return;
    const saved = selectBehavior(next);
    if (saved) {
      setCloseError('');
      const target = closeBehaviorOptions.find((item) => item.value === next);
      setCloseStatus(`已将关闭主窗口动作设为「${target?.label ?? next}」。`);
    } else {
      setCloseStatus('');
      setCloseError('关闭行为设置保存失败，请稍后重试。');
    }
  }

  const activeCloseOption =
    closeBehaviorOptions.find((item) => item.value === behavior) ?? closeBehaviorOptions[0];

  return (
    <div className="general-behavior-group">
      <div className="startup-page-field">
        <span className="startup-page-label">跟随系统启动</span>
        <Switch
          checked={autostartEnabled}
          disabled={autostartLoading}
          onChange={(checked) => void handleAutostartChange(checked)}
          label={autostartEnabled ? '已开启（开机后自动启动崽记）' : '已关闭（默认不随系统启动）'}
        />
        {autostartStatus && (
          <span className="startup-page-status" role="status">
            {autostartStatus}
          </span>
        )}
      </div>
      <p className="startup-page-hint">
        开启后会写入当前用户的 Windows 启动项（仅影响当前账号，卸载时可一并清理），默认关闭。
      </p>
      {autostartError && <NoticeBanner tone="danger">{autostartError}</NoticeBanner>}

      <div className="startup-page-field general-behavior-row">
        <span className="startup-page-label">关闭主窗口时</span>
        <div className="startup-page-control">
          <ChoiceMenu
            options={closeMenuOptions}
            value={behavior}
            ariaLabel="关闭主窗口行为"
            onChange={handleCloseBehaviorChange}
          />
        </div>
        {closeStatus && (
          <span className="startup-page-status" role="status">
            {closeStatus}
          </span>
        )}
      </div>
      <p className="startup-page-hint">{activeCloseOption.description}</p>
      {closeError && <NoticeBanner tone="danger">{closeError}</NoticeBanner>}
    </div>
  );
}
