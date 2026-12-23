/**
 * @file 共享分波次战斗流程节点编辑器（类 onmyoji-flow 节点流），供两种模式共同复用。
 */
import { memo, useState } from 'react';
import { Button, ChoiceMenu, IconButton, Input, Textarea } from '@zaiji/ui';
import { AssetImage } from '../../../shared/components/AssetImage';
import type { BattleFlowStep, LineupVariant } from '../model/lineup-types';
import { resolveHeroDisplay, resolveRoleDisplay } from '../utils/lineup-display';

/** 战斗流程节点面板入参。 */
interface LineupFlowPanelProps {
  /** 当前档位数据。 */
  readonly variant: LineupVariant;
  /** 是否处于沉浸一图流纯净预览态。 */
  readonly previewMode?: boolean;
  /** 更新流程节点列表的回调。 */
  readonly onChangeSteps: (steps: readonly BattleFlowStep[]) => void;
}

/** 解析流程节点行动单位名称与头像。@param variant 档位。@param slotId 槽位编号。@returns 名称与头像。 */
function resolveActor(
  variant: LineupVariant,
  slotId: string,
): { name: string; avatar: string | null } {
  if (slotId === 'onmyoji') {
    const role = resolveRoleDisplay(variant.onmyoji.roleId);
    return { name: role.name, avatar: role.avatar };
  }
  const slot = variant.slots.find((item) => item.id === slotId);
  const hero = resolveHeroDisplay(slot?.heroId ?? null);
  return { name: hero.name, avatar: hero.avatar };
}

/**
 * 渲染分波次战斗流程节点列表及行内添加/编辑/删除功能。
 * @param props 档位数据、预览态标记与变更回调。
 * @returns 流程节点面板。
 */
export const LineupFlowPanel = memo(function LineupFlowPanel({
  variant,
  previewMode = false,
  onChangeSteps,
}: LineupFlowPanelProps) {
  /** editingId 控制当前展开行内编辑器的流程节点。 */
  const [editingId, setEditingId] = useState<string | null>(null);

  /** 新增一条默认流程节点并直接展开编辑。 */
  function handleAddStep(): void {
    const nextStep: BattleFlowStep = {
      id: `flow-${Date.now().toString(36)}`,
      wave: `P${variant.flowSteps.length + 1} 阶段`,
      actorSlotId: variant.slots[0]?.id ?? 'onmyoji',
      action: '妖术输出',
      targetMark: '全自动',
      condition: '',
      detail: '补充该回合绿标/红标、切普攻或鬼火要点。',
    };
    onChangeSteps([...variant.flowSteps, nextStep]);
    setEditingId(nextStep.id);
  }

  /** 更新单条节点字段。 */
  function updateStep(stepId: string, patch: Partial<BattleFlowStep>): void {
    onChangeSteps(
      variant.flowSteps.map((step) => (step.id === stepId ? { ...step, ...patch } : step)),
    );
  }

  return (
    <section className="lc-panel" aria-label="战斗操作流程节点">
      <div className="lc-panel-head">
        <h3>
          战斗操作流程 / 行动轴要点
          {!previewMode && <span className="lc-tag lc-tag--ext">本地保存 · 不写入游戏码</span>}
        </h3>
        {!previewMode && (
          <Button
            size="xs"
            variant="secondary"
            className="lc-btn lc-btn--sm"
            onClick={handleAddStep}
          >
            + 添加流程节点
          </Button>
        )}
      </div>
      {variant.flowSteps.length === 0 ? (
        <div className="lc-flow-empty">
          暂无战斗操作节点，可点击「+ 添加流程节点」记录分波次标记与切技能要点。
        </div>
      ) : (
        <div className="lc-flow-list">
          {variant.flowSteps.map((step) => {
            const actor = resolveActor(variant, step.actorSlotId);
            const isEditing = !previewMode && editingId === step.id;
            return (
              <div key={step.id} className="lc-flow-node">
                <div className="lc-flow-head">
                  <div className="lc-flow-actor">
                    <span className="lc-tag lc-tag--accent">{step.wave}</span>
                    {actor.avatar && (
                      <AssetImage
                        src={actor.avatar}
                        alt={actor.name}
                        width={24}
                        height={24}
                        className="lc-flow-avatar"
                      />
                    )}
                    <span>
                      {actor.name} · {step.action}
                    </span>
                  </div>
                  <div className="lc-lib-actions">
                    <span className="lc-tag lc-tag--neutral">{step.targetMark || '全自动'}</span>
                    {!previewMode && (
                      <>
                        <Button
                          size="xs"
                          variant="ghost"
                          className="lc-btn lc-btn--sm lc-btn--ghost"
                          onClick={() => setEditingId(isEditing ? null : step.id)}
                        >
                          {isEditing ? '完成' : '编辑'}
                        </Button>
                        <IconButton
                          size="xs"
                          variant="ghost"
                          shape="default"
                          icon="close"
                          label={`删除流程节点 ${step.wave}`}
                          className="lc-btn lc-btn--sm lc-btn--ghost lc-btn--danger"
                          onClick={() =>
                            onChangeSteps(variant.flowSteps.filter((item) => item.id !== step.id))
                          }
                        />
                      </>
                    )}
                  </div>
                </div>
                {isEditing ? (
                  <div className="lc-dialog-stack">
                    <div className="lc-flow-edit-grid">
                      <Input
                        type="text"
                        controlSize="sm"
                        aria-label="波次标题"
                        value={step.wave}
                        placeholder="如 P1 一回目"
                        onChange={(event) => updateStep(step.id, { wave: event.target.value })}
                      />
                      <ChoiceMenu
                        size="sm"
                        ariaLabel="行动单位"
                        value={step.actorSlotId}
                        options={[
                          ...variant.slots.map((slot, idx) => ({
                            value: slot.id,
                            label: `槽位 #${idx + 1} · ${resolveHeroDisplay(slot.heroId).name}`,
                          })),
                          {
                            value: 'onmyoji',
                            label: `阴阳师 · ${resolveRoleDisplay(variant.onmyoji.roleId).name}`,
                          },
                        ]}
                        onChange={(actorSlotId) => updateStep(step.id, { actorSlotId })}
                      />
                      <Input
                        type="text"
                        controlSize="sm"
                        aria-label="动作说明"
                        value={step.action}
                        placeholder="如 锁三爆发"
                        onChange={(event) => updateStep(step.id, { action: event.target.value })}
                      />
                      <Input
                        type="text"
                        controlSize="sm"
                        aria-label="标记要求"
                        value={step.targetMark}
                        placeholder="如 绿标主C / 红标主怪"
                        onChange={(event) =>
                          updateStep(step.id, { targetMark: event.target.value })
                        }
                      />
                    </div>
                    <Textarea
                      rows={2}
                      aria-label="流程节点详情"
                      value={step.detail}
                      onChange={(event) => updateStep(step.id, { detail: event.target.value })}
                    />
                  </div>
                ) : (
                  <div className="lc-flow-detail">{step.detail}</div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
});
