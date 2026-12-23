/** @file GitHub 模型下载源与镜像加速前缀配置表单。 */
import { useState, type FormEvent } from 'react';
import { Button, Input } from '@zaiji/ui';
import {
  validatePetDownloadSourceInput,
  type PetDownloadSourceConfig,
} from '../model/pet-download-source';

/** PetDownloadSourceForm 的输入与回调契约。 */
interface PetDownloadSourceFormProps {
  /** 当前持久化的下载源配置。 */
  readonly sourceConfig: PetDownloadSourceConfig;
  /** 是否正在刷新远程清单。 */
  readonly catalogLoading: boolean;
  /** 保存配置回调。 */
  readonly onSaveSource: (next: PetDownloadSourceConfig) => Promise<boolean>;
  /** 立即刷新远程清单回调。 */
  readonly onRefreshCatalog: () => Promise<void>;
  /** 向父弹框回传成功提示。 */
  readonly onFeedback: (message: string) => void;
}

/**
 * 渲染 GitHub 仓库、Release 标签与可选镜像加速前缀表单，提交前执行格式校验。
 * @param props 当前配置与保存、刷新回调。
 * @returns 下载源设置表单。
 */
export function PetDownloadSourceForm({
  sourceConfig,
  catalogLoading,
  onSaveSource,
  onRefreshCatalog,
  onFeedback,
}: PetDownloadSourceFormProps) {
  const [repo, setRepo] = useState(sourceConfig.repo);
  const [releaseTag, setReleaseTag] = useState(sourceConfig.releaseTag);
  const [mirrorPrefix, setMirrorPrefix] = useState(sourceConfig.mirrorPrefix);
  const [formError, setFormError] = useState('');

  /** 校验并保存下载源设置。@param event 表单提交事件。@returns 保存任务。 */
  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const next: PetDownloadSourceConfig = { repo, releaseTag, mirrorPrefix };
    const invalid = validatePetDownloadSourceInput(next);
    if (invalid) {
      setFormError(invalid);
      return;
    }
    setFormError('');
    const ok = await onSaveSource(next);
    if (ok) onFeedback('下载源配置已保存。');
  }

  return (
    <form className="pet-source-form" onSubmit={(event) => void handleSubmit(event)}>
      <h3>GitHub 模型下载源与镜像加速</h3>
      <label className="pet-source-field">
        <span>GitHub 仓库（owner/repo）</span>
        <Input
          controlSize="sm"
          type="text"
          placeholder="例如：YiStick/zaiji"
          value={repo}
          onChange={(event) => setRepo(event.target.value)}
        />
      </label>
      <label className="pet-source-field">
        <span>Release 标签</span>
        <Input
          controlSize="sm"
          type="text"
          placeholder="pet-models-v1"
          value={releaseTag}
          onChange={(event) => setReleaseTag(event.target.value)}
        />
      </label>
      <label className="pet-source-field">
        <span>镜像加速前缀（可选，留空直连 GitHub）</span>
        <Input
          controlSize="sm"
          type="url"
          placeholder="例如：https://ghproxy.net/"
          value={mirrorPrefix}
          onChange={(event) => setMirrorPrefix(event.target.value)}
        />
      </label>
      <div className="pet-storage-actions">
        <Button type="submit" size="sm" variant="primary">
          保存下载源
        </Button>
        <Button
          size="sm"
          variant="secondary"
          disabled={catalogLoading || !sourceConfig.repo}
          loading={catalogLoading}
          onClick={() => void onRefreshCatalog()}
        >
          {catalogLoading ? '刷新中…' : '刷新远程清单'}
        </Button>
      </div>
      {formError && (
        <p role="alert" className="pet-dialog-error">
          {formError}
        </p>
      )}
    </form>
  );
}
