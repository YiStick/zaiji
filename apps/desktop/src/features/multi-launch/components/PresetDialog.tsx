/** @file 多开方案的新建、另存为与重命名表单弹框。 */
import { useState } from 'react';
import { Button, Dialog, Input, NoticeBanner } from '@zaiji/ui';

/** 方案表单弹框支持的三种编辑模式。 */
export type PresetDialogMode = 'create' | 'duplicate' | 'rename';

/** PresetDialog 的输入与提交契约。 */
interface PresetDialogProps {
  /** 当前弹框用途。 */
  readonly mode: PresetDialogMode;
  /** 初始名称与备注。 */
  readonly initialName: string;
  readonly initialDescription?: string;
  /** 关闭弹框。 */
  readonly onClose: () => void;
  /** 提交结果，返回错误信息或空字符串表示成功。 */
  readonly onSubmit: (values: {
    readonly name: string;
    readonly description: string;
    readonly windowCount: number;
  }) => string;
}

/** 根据模式映射弹框标题与确认文案。@param mode 弹框模式。@returns 标题与按钮名。 */
function dialogLabels(mode: PresetDialogMode): { title: string; confirm: string } {
  if (mode === 'create') return { title: '新建多开方案', confirm: '创建方案' };
  if (mode === 'duplicate') return { title: '另存为新方案', confirm: '另存方案' };
  return { title: '重命名方案', confirm: '保存名称' };
}

/** 渲染方案名称、备注与可选窗口数量表单。@param props 模式、初值与回调。@returns 模态弹框。 */
export function PresetDialog({
  mode,
  initialName,
  initialDescription = '',
  onClose,
  onSubmit,
}: PresetDialogProps) {
  /** 表单草稿与提交错误状态。 */
  const [name, setName] = useState(initialName);
  const [description, setDescription] = useState(initialDescription);
  const [windowCount, setWindowCount] = useState('2');
  const [error, setError] = useState('');
  const labels = dialogLabels(mode);
  /** 校验并提交表单。@returns 无返回值。 */
  function submit(): void {
    const trimmed = name.trim();
    if (!trimmed) {
      setError('请输入方案名称。');
      return;
    }
    const parsedCount = Math.max(1, Math.min(20, Math.round(Number(windowCount) || 2)));
    const reason = onSubmit({
      name: trimmed,
      description: description.trim(),
      windowCount: parsedCount,
    });
    if (reason) setError(reason);
    else onClose();
  }
  return (
    <Dialog
      open
      title={labels.title}
      size="md"
      closeLabel="关闭"
      className="multi-preset-dialog"
      onClose={onClose}
      footer={
        <div className="multi-preset-dialog-actions">
          <Button size="sm" variant="secondary" onClick={onClose}>
            取消
          </Button>
          <Button size="sm" variant="primary" onClick={submit}>
            {labels.confirm}
          </Button>
        </div>
      }
    >
      <div className="multi-preset-form">
        <label>
          方案名称
          <Input
            type="text"
            controlSize="sm"
            maxLength={40}
            value={name}
            placeholder="例如：魂土三开、日常双开"
            onChange={(event) => {
              setName(event.target.value);
              if (error) setError('');
            }}
          />
        </label>
        <label>
          场景备注（可选）
          <Input
            type="text"
            controlSize="sm"
            maxLength={120}
            value={description}
            placeholder="记录使用场景或账号组合，方便在工作台辨认"
            onChange={(event) => setDescription(event.target.value)}
          />
        </label>
        {mode === 'create' && (
          <label>
            初始窗口数
            <Input
              type="number"
              controlSize="sm"
              min={1}
              max={20}
              step={1}
              value={windowCount}
              onChange={(event) => setWindowCount(event.target.value)}
            />
          </label>
        )}
        {mode === 'duplicate' && (
          <p className="multi-preset-hint">
            另存为将保留当前窗口标识、账号绑定与排列参数，避免重复创建孤立实例目录。
          </p>
        )}
        {error && <NoticeBanner tone="danger">{error}</NoticeBanner>}
      </div>
    </Dialog>
  );
}
