/** @file 展示博主方案来源平台、提取方式、二维码与码内规则目录预览入口。 */
import { useEffect, useState } from 'react';
import { Button, SectionHeader } from '@zaiji/ui';
import { AssetImage } from '../../../shared/components/AssetImage';
import {
  CREATOR_CAPTURE_LABELS,
  CREATOR_PLATFORM_LABELS,
  detectCreatorPlatform,
} from '../model/creator-sources';
import type { CreatorScheme } from '../model/discard-types';
import {
  decodeSchemePayloadSummary,
  type SchemePayloadSummary,
} from '../model/scheme-payload-summary';
import { CreatorSourceLinks } from './CreatorSourceLinks';
import { SchemeRulesDialog } from './SchemeRulesDialog';

/** 单份博主方案的资料与查看动作。 */
interface CreatorSchemeCardProps {
  /** entry 是来源条目，二维码直接展示，不应用到角色库存。 */
  readonly entry: CreatorScheme;
}

/** 展示一个独立方案、来源平台/提取方式标签、二维码及「查看码内规则」入口。@param props 方案资料。@returns 方案卡片。 */
export function CreatorSchemeCard({ entry }: CreatorSchemeCardProps) {
  const [summary, setSummary] = useState<SchemePayloadSummary | null>(null);
  const [rulesOpen, setRulesOpen] = useState(false);

  useEffect(() => {
    let active = true;
    void decodeSchemePayloadSummary(entry.payload)
      .then((result) => {
        if (active) setSummary(result);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [entry.payload]);

  const kind = entry.kind === 'discard' ? '弃置码' : '强化码';
  const tierClass = {
    通用: 'common',
    新手: 'beginner',
    中练度: 'intermediate',
    中高练度: 'advanced',
    高练度: 'advanced',
  }[entry.tier];
  const platformLabel = CREATOR_PLATFORM_LABELS[detectCreatorPlatform(entry)];
  const captureLabel = entry.captureSource
    ? CREATOR_CAPTURE_LABELS[entry.captureSource]
    : '图文原图';

  return (
    <>
      <article className="discard-panel discard-scheme">
        <SectionHeader
          title={`${kind} · ${entry.author} ${entry.version}`}
          level={3}
          size="card"
          actions={<span className={`discard-tier discard-tier--${tierClass}`}>{entry.tier}</span>}
        />
        <div className="scheme-meta-badges" aria-label="方案来源标签">
          <span className="scheme-tag">{platformLabel}</span>
          <span className="scheme-tag scheme-tag--capture">
            {captureLabel}
            {entry.captureTimestamp ? ` ${entry.captureTimestamp}` : ''}
          </span>
          <span className="scheme-tag">发布于 {entry.published}</span>
        </div>
        <p>{entry.recommendation}</p>
        <div className="discard-scheme-code">
          <AssetImage
            className="discard-qr"
            src={entry.image}
            alt={`${entry.author}${entry.tier}${kind}二维码`}
          />
        </div>
        <p className="discard-help">{entry.scope}</p>
        <p className="discard-meta">核对于 {entry.checked}</p>
        <div className="discard-actions">
          <Button
            size="sm"
            variant="secondary"
            className="outline"
            onClick={() => setRulesOpen(true)}
          >
            {summary ? `查看码内规则（共 ${summary.ruleCount} 条）` : '查看码内规则'}
          </Button>
          <a
            className="outline discard-save-code"
            href={entry.image}
            download={`${entry.author}-${entry.version}-${entry.tier}-${kind}.png`}
          >
            保存二维码
          </a>
          <CreatorSourceLinks entry={entry} />
        </div>
      </article>

      {rulesOpen && (
        <SchemeRulesDialog
          entry={entry}
          initialSummary={summary}
          onClose={() => setRulesOpen(false)}
        />
      )}
    </>
  );
}
