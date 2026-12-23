/** @file 验证600ms只作为单因素实验、历史按750ms归组，以及确认/创建诊断的隐私和协议边界。 */
import { expect, test } from 'vitest';
import { benchmarkExperiments } from '../src/features/multi-launch/model/benchmark-experiments';
import { parseCreationPhases } from '../src/features/multi-launch/model/creation-phases';
import { parseLaunchExperiments } from '../src/features/multi-launch/model/launch-experiments';
import { startupPreset } from '../src/features/multi-launch/model/startup-presets';
import { parseStartupDiagnostics } from '../src/features/multi-launch/model/startup-diagnostics';
import { parseStartupVerification } from '../src/features/multi-launch/model/startup-verification';

/** 生成没有身份的模拟失败轨迹。@returns 尺寸成功但位置超时的原生诊断。 */
function positionFailure() {
  return {
    stage: 'position-fallback',
    size_confirmed: true,
    position_confirmed: false,
    last_client: [1280, 720],
    confirmation: { requested_ms: 600, used_ms: 750, fallback: 'position-unconfirmed' },
    position_failure: {
      code: 'position-timeout',
      samples: [
        {
          client: [1280, 720],
          visible_size: [1282, 762],
          visible_delta: [5, -6],
          outer_delta: [5, -6],
          size_delta: [0, 0],
          os_error: null,
          pid: 123,
          path: 'secret',
        },
      ],
    },
    before: [0, 0],
    after_placement: null,
    after_confirmation: [5, 6],
    after_clamp: [5, 6],
    placement: null,
    clamp: null,
  };
}

test('600ms预设只改确认预算，标准保留750ms并拒绝500或任意数值', () => {
  /** standard/candidate为独立快照，不因切换而叠加其他实验。 */
  const standard = startupPreset('default');
  const candidate = startupPreset('confirmation-600ms');
  expect(standard.confirmationMs).toBe(750);
  expect(candidate).toEqual({ ...standard, confirmationMs: 600 });
  for (const value of [500, 0, 599, 601, '600', null, Infinity]) {
    expect(parseLaunchExperiments({ confirmationMs: value })).toEqual(standard);
  }
  expect(benchmarkExperiments('startup-native-creation-v7', candidate)?.confirmationMs).toBe(750);
  expect(benchmarkExperiments('startup-confirmation-v8', candidate)?.confirmationMs).toBe(600);
});

test('位置超时保留真实尺寸证明和相对误差，错误文字与身份不会进入计时', () => {
  /** result只暴露允许的阶段、误差及系统码，未知字段完全丢弃。 */
  const result = parseStartupVerification(positionFailure());
  expect(result?.sizeConfirmed).toBe(true);
  expect(result?.positionConfirmed).toBe(false);
  expect(result?.positionFailure).toEqual({
    code: 'position-timeout',
    samples: [
      {
        client: [1280, 720],
        visible_size: [1282, 762],
        visible_delta: [5, -6],
        outer_delta: [5, -6],
        size_delta: [0, 0],
        os_error: null,
      },
    ],
  });
  expect(JSON.stringify(result)).not.toMatch(/secret|pid|path/);
  expect(parseStartupVerification({ before: [0, 0] })).toBeUndefined();
});

test('未知阶段、伪造错误码和不一致快速预算会损坏诊断，不伪造业务成功', () => {
  /** invalids保留边界错误，验证未知字符串和非法数值无法落盘。 */
  const invalids: unknown[] = [
    { ...positionFailure(), stage: 'secret-account-name' },
    { ...positionFailure(), confirmation: { requested_ms: 750, used_ms: 600, fallback: null } },
    { ...positionFailure(), confirmation: { requested_ms: '600', used_ms: 600, fallback: null } },
    {
      ...positionFailure(),
      position_failure: {
        code: 'position-submit',
        samples: [{ ...positionFailure().position_failure.samples[0], os_error: -1 }],
      },
    },
  ];
  for (const value of invalids) expect(() => parseStartupVerification(value)).toThrow();
  const diagnostics = parseStartupDiagnostics({
    resources: {
      enabled: false,
      available: false,
      sampling_ms: 0,
      cpu_ms: null,
      read_bytes: null,
      write_bytes: null,
      other_bytes: null,
    },
    observation: { checks: 1, event_wakes: 1, timer_wakes: 0, subscribed: true },
    position_trace: invalids[0],
  });
  expect(diagnostics.status).toBe('invalid');
});

test('创建细分只属于实际新建前缀，非法归属或耗时被拒绝', () => {
  /** phases为成功创建诊断，额外标识不应复制进性能历史。 */
  const phases = {
    registry_read_ms: 1,
    prepare_ms: 2,
    instance_spawn_ms: 3,
    identity_ms: 1,
    registry_write_ms: 2,
    total_ms: 9,
    account: {
      account_check_ms: 1,
      environment_ms: 0.2,
      instance_prepare_ms: 0.3,
      spawn_ms: 0.5,
      account_commit_ms: 1,
      path: 'secret',
    },
    pid: 321,
  };
  const result = parseCreationPhases([{ slot: 2, phases }], [2]);
  expect(result?.[0].phases.total_ms).toBe(9);
  expect(JSON.stringify(result)).not.toMatch(/secret|pid|path/);
  expect(() => parseCreationPhases([{ slot: 1, phases }], [2])).toThrow();
  expect(() =>
    parseCreationPhases([{ slot: 2, phases: { ...phases, total_ms: NaN } }], [2]),
  ).toThrow();
  expect(() => parseCreationPhases([], [2])).toThrow();
  expect(parseCreationPhases(undefined, [2])).toBeUndefined();
});
