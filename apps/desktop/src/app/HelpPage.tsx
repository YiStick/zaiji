/** @file 2.0 帮助中心（utility 骨架）：漫游导览重播、桌面快捷键速查、只读安全说明与诊断入口。 */
import { useState } from 'react';
import { Badge, Button, Card, KeyValueList, NoticeBanner, ResponsiveGrid } from '@zaiji/ui';
import { AppUpdateCard } from '../features/app-updater/public';
import { PageFrame } from '../shared/components/PageFrame';
import {
  exportClientDiagnosticBundle,
  openClientLogsDirectory,
} from '../shared/logging/client-logger';
import { pageDefinitions } from '../shared/page-definitions';
import { dispatchClientIntent } from '../shared/stores/window-intent-bus';

/** HelpPage 组件属性。 */
export interface HelpPageProps {
  readonly onOpenSection: (section: string) => void;
}

const SHORTCUT_ITEMS = [
  { label: 'Ctrl + B', value: '在展开（216px）与窄轨（68px）间折叠侧边导航' },
  { label: 'Ctrl + ,', value: '一键跳转至设置中心调整双轴风格与式神配色' },
  { label: 'Ctrl + K', value: '快速聚焦当前页面的筛选或检索输入框' },
  { label: 'Ctrl + R', value: '原地重读当前激活角色的实时游戏快照' },
  { label: 'Esc / ← / →', value: '在漫游引导与抽屉弹框中步进切换或安全退出' },
] as const;

const SAFETY_ITEMS = [
  { label: '只读采集边界', value: '仅通过受控只读桥接读取本地快照，零自动化点击、零写内存' },
  { label: '四态诚实原则', value: '严格区分就绪数值、未读取、未知与读取失败，绝不伪造 0' },
  { label: '脱敏日志保护', value: '自动抹除本机 Windows 用户路径与敏感标识，仅保留 7 天 / 50MB' },
] as const;

/** 渲染帮助与指南中心页面。 */
export function HelpPage({ onOpenSection }: HelpPageProps) {
  const [diagNotice, setDiagNotice] = useState('');
  const [diagError, setDiagError] = useState(false);
  const [diagBusy, setDiagBusy] = useState(false);

  function replayShellTour(): void {
    dispatchClientIntent({ type: 'start-roaming-tour', tourId: 'shell' });
  }

  async function handleOpenLogs(): Promise<void> {
    if (diagBusy) return;
    setDiagBusy(true);
    setDiagError(false);
    try {
      const dir = await openClientLogsDirectory();
      setDiagNotice(
        dir ? `已打开日志目录：${dir}` : '当前为预览环境，桌面端运行后可直达日志目录。',
      );
    } catch (reason) {
      setDiagError(true);
      setDiagNotice(`打开日志目录失败：${String(reason)}`);
    } finally {
      setDiagBusy(false);
    }
  }

  async function handleExportDiag(): Promise<void> {
    if (diagBusy) return;
    setDiagBusy(true);
    setDiagError(false);
    try {
      const saved = await exportClientDiagnosticBundle();
      setDiagNotice(saved ? `已导出脱敏诊断包：${saved}` : '当前未选择保存路径或处于非桌面环境。');
    } catch (reason) {
      setDiagError(true);
      setDiagNotice(`导出诊断包失败：${String(reason)}`);
    } finally {
      setDiagBusy(false);
    }
  }

  return (
    <PageFrame
      page={pageDefinitions.help}
      skeleton="utility"
      actions={
        <Button size="sm" variant="primary" onClick={replayShellTour}>
          重播主界面漫游引导
        </Button>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <AppUpdateCard />
        <ResponsiveGrid preset="two-col">
          <Card style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <strong>分步漫游引导重播</strong>
              <Badge tone="info">随时跳过</Badge>
            </div>
            <p style={{ margin: 0, fontSize: 'var(--z-type-meta)', color: 'var(--z-text-2)' }}>
              所有新手指引均采用非强制聚光灯漫游气泡，可随时重播核心工作流演示：
            </p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              <Button size="sm" variant="secondary" onClick={replayShellTour}>
                应用外壳 4 步导览
              </Button>
              <Button size="sm" variant="secondary" onClick={() => onOpenSection('workbench')}>
                前往工作台导览
              </Button>
              <Button size="sm" variant="secondary" onClick={() => onOpenSection('windows')}>
                前往多开排布导览
              </Button>
            </div>
          </Card>

          <Card style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <strong>日志与问题诊断反馈</strong>
              <Badge tone="neutral">自动脱敏</Badge>
            </div>
            <p style={{ margin: 0, fontSize: 'var(--z-type-meta)', color: 'var(--z-text-2)' }}>
              遇到读取或界面异常时，可一键导出脱敏 `.zip` 诊断包（含最近操作轨迹与错误堆栈）：
            </p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              <Button
                size="sm"
                variant="secondary"
                disabled={diagBusy}
                onClick={() => void handleOpenLogs()}
              >
                打开日志文件夹
              </Button>
              <Button
                size="sm"
                variant="secondary"
                disabled={diagBusy}
                onClick={() => void handleExportDiag()}
              >
                导出脱敏诊断包 (.zip)
              </Button>
              <Button size="sm" variant="ghost" onClick={() => onOpenSection('settings')}>
                前往设置中心
              </Button>
            </div>
            {diagNotice && (
              <NoticeBanner tone={diagError ? 'danger' : 'info'}>{diagNotice}</NoticeBanner>
            )}
          </Card>
        </ResponsiveGrid>

        <ResponsiveGrid preset="two-col">
          <Card style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <strong>桌面端全局快捷键</strong>
            <KeyValueList
              valueAlign="left"
              items={SHORTCUT_ITEMS.map((i) => ({
                key: i.label,
                label: i.label,
                value: i.value,
                numeric: false,
              }))}
            />
          </Card>

          <Card style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <strong>安全红线与数据契约</strong>
            <KeyValueList
              valueAlign="left"
              items={SAFETY_ITEMS.map((i) => ({
                key: i.label,
                label: i.label,
                value: i.value,
                numeric: false,
              }))}
            />
          </Card>
        </ResponsiveGrid>
      </div>
    </PageFrame>
  );
}
