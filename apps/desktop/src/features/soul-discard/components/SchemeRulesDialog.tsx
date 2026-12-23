/** @file 展示从博主二维码 `eN...` 载荷原生解压出来的完整中文规则目录弹框。 */
import { useEffect, useState } from 'react';
import { Dialog } from '@zaiji/ui';
import type { CreatorScheme } from '../model/discard-types';
import {
  decodeSchemePayloadSummary,
  type SchemePayloadSummary,
} from '../model/scheme-payload-summary';

/** SchemeRulesDialog 的输入与关闭契约。 */
interface SchemeRulesDialogProps {
  /** 要查看码内规则目录的博主方案。 */
  readonly entry: CreatorScheme;
  /** 可选已预解码的摘要，避免重复解压。 */
  readonly initialSummary?: SchemePayloadSummary | null;
  readonly onClose: () => void;
}

/**
 * 在不透明详情弹框中展示博主二维码内包含的全部中文规则条目，帮助玩家扫码前先核对。
 * @param props 方案资料、可选缓存摘要与关闭回调。
 * @returns 码内规则目录弹框。
 */
export function SchemeRulesDialog({ entry, initialSummary, onClose }: SchemeRulesDialogProps) {
  const [summary, setSummary] = useState<SchemePayloadSummary | null>(initialSummary ?? null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (initialSummary) return;
    let active = true;
    void decodeSchemePayloadSummary(entry.payload)
      .then((result) => {
        if (active) setSummary(result);
      })
      .catch((reason) => {
        if (active) setError(`规则目录解压失败：${String(reason)}`);
      });
    return () => {
      active = false;
    };
  }, [entry.payload, initialSummary]);

  const kindLabel = entry.kind === 'discard' ? '弃置方案' : '强化方案';

  return (
    <Dialog
      open
      title={`码内规则目录 · ${entry.author} ${entry.version}`}
      size="xl"
      closeLabel="关闭"
      onClose={onClose}
    >
      <p className="discard-help">
        {entry.tier} · {kindLabel} · 发布于 {entry.published}
        （以下规则名称直接由游戏二维码载荷解压提取，未做人工改写）
      </p>

      {!summary && !error && <p role="status">正在解压游戏方案规则目录…</p>}
      {error && <p role="alert">{error}</p>}

      {summary && (
        <>
          <p>
            共解析出 <strong>{summary.ruleCount}</strong> 条
            {summary.kind === 'discard' ? '弃置' : '强化'}规则：
          </p>
          <ul className="scheme-rules-list" aria-label="码内全部规则名称">
            {summary.ruleNames.map((name, index) => (
              <li key={`${index}-${name}`}>
                {index + 1}. {name}
              </li>
            ))}
          </ul>
        </>
      )}
    </Dialog>
  );
}
