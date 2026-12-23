/** @file 将当前角色最新库存、推荐方案、游戏内方案与三合一合成槽推演送入合成工作区。 */
import { useMemo, useState } from 'react';
import { Button, SkeletonScreen } from '@zaiji/ui';
import { PageFrame } from '../../shared/components/PageFrame';
import { pageDefinitions } from '../../shared/page-definitions';
import type { AccountSnapshot } from '../../shared/types/account-types';
import { accountKey } from '../account-read/overview';
import { RealmCardSynthesisWorkspace } from './components/RealmCardSynthesisWorkspace';
import { SynthesisQuickRecipeLab } from './components/SynthesisQuickRecipeLab';
import { buildSynthesisInventory } from './model/synthesis-inventory';
import { buildSynthesisPlan } from './model/synthesis-plan';
import type { SynthesisPreferences } from './model/synthesis-preferences';
import {
  loadSynthesisPreferences,
  saveSynthesisPreferences,
} from './services/synthesis-preference-storage';
import './realm-card-synthesis.css';
import './styles/game-synthesis.css';
import './styles/game-synthesis-review.css';
import './styles/game-synthesis-missing-dialog.css';
import './styles/game-synthesis-conflicts-dialog.css';
import './styles/synthesis-goal-bar.css';
import './styles/synthesis-steps.css';
import './styles/synthesis-step-info.css';
import './styles/synthesis-focus.css';
import './styles/synthesis-simulation.css';
import './styles/synthesis-20.css';

/** 页面只接收最新快照，不自行读取游戏或持有角色选择状态。 */
interface RealmCardSynthesisPageProps {
  /** 当前角色最近一次读取的快照；无角色时为空。 */
  readonly snapshot: AccountSnapshot | null;
  /** 本地角色档案是否仍在恢复。 */
  readonly isLoading: boolean;
  /** 打开应用共用的数据档案页。 */
  readonly onReading: () => void;
}

/** 展示推荐与原始库存。@param props 快照、恢复状态及读取入口。@returns 养成规划的合成页面。 */
export function RealmCardSynthesisPage(props: RealmCardSynthesisPageProps) {
  const roleKey = props.snapshot ? accountKey(props.snapshot) : null;
  return <RealmCardSynthesisRole key={roleKey ?? 'unidentified'} {...props} role={roleKey} />;
}

interface RealmCardSynthesisRoleProps extends RealmCardSynthesisPageProps {
  readonly role: string | null;
}

function RealmCardSynthesisRole({
  role,
  snapshot,
  isLoading,
  onReading,
}: RealmCardSynthesisRoleProps) {
  const [preferences, setPreferences] = useState(() => loadSynthesisPreferences(role));
  const [labOpen, setLabOpen] = useState(false);
  const readError = Boolean(snapshot?.errors?.realm_cards);
  const inventory = useMemo(
    () => (readError ? null : buildSynthesisInventory(snapshot?.realm_cards, preferences)),
    [snapshot?.realm_cards, readError, preferences],
  );
  const plan = useMemo(
    () => (inventory ? buildSynthesisPlan(inventory, preferences) : null),
    [inventory, preferences],
  );
  const waiting = isLoading && !snapshot;

  function updatePreferences(next: SynthesisPreferences): void {
    setPreferences(next);
    saveSynthesisPreferences(role, next);
  }

  return (
    <PageFrame
      page={pageDefinitions['realm-card-synthesis']}
      className="synthesis-page"
      skeleton="utility"
      headerVariant="compact"
      actions={
        !waiting && (
          <div className="synthesis-header-actions">
            <Button size="sm" variant="secondary" onClick={() => setLabOpen(true)}>
              合成槽模拟
            </Button>
            <Button size="sm" variant="primary" onClick={onReading}>
              {inventory ? '更新库存' : '读取数据'}
            </Button>
          </div>
        )
      }
    >
      {waiting ? (
        <section className="panel synthesis-panel" role="status" aria-busy="true">
          <p className="synthesis-note">正在恢复角色档案…</p>
          <div aria-hidden="true">
            <SkeletonScreen preset="utility" delayMs={0} label="正在恢复角色档案…" />
          </div>
        </section>
      ) : (
        <RealmCardSynthesisWorkspace
          role={role}
          snapshot={snapshot}
          inventory={inventory}
          plan={plan}
          readError={readError}
          preferences={preferences}
          onPreferencesChange={updatePreferences}
        />
      )}
      <SynthesisQuickRecipeLab open={labOpen} onClose={() => setLabOpen(false)} />
    </PageFrame>
  );
}
