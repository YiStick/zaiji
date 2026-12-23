/** @file 覆盖启动确认诊断、运行诊断白名单与自定义接缝收敛模型的未命中分支。 */
import { describe, expect, it } from 'vitest';
import {
  resolveCustom,
  type PositionedWindow,
} from '../src/features/multi-launch/model/custom-window-positions';
import {
  parseMovementTiming,
  parseStartupDiagnostics,
} from '../src/features/multi-launch/model/startup-diagnostics';
import { parseStartupVerification } from '../src/features/multi-launch/model/startup-verification';

/** 构造合法启动确认样本。@param overrides 覆盖字段。@returns 确认诊断对象。 */
function makeVerification(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    stage: 'complete',
    size_confirmed: true,
    position_confirmed: true,
    last_client: [800, 600],
    confirmation: { requested_ms: 600, used_ms: 600, fallback: null },
    position_failure: null,
    ...overrides,
  };
}

/** 构造合法启动诊断记录。@param overrides 覆盖字段。@returns 诊断记录容器。 */
function makeDiagnostics(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    resources: {
      enabled: true,
      available: true,
      sampling_ms: 1.5,
      cpu_ms: 12,
      read_bytes: 1024,
      write_bytes: 512,
      other_bytes: 64,
    },
    observation: {
      checks: 3,
      event_wakes: 2,
      timer_wakes: 1,
      subscribed: true,
      interval_ms: 50,
      query_ms: 0.4,
      other_wakes: 0,
      wait_failures: 0,
      found_after_timer: false,
      main_events: 1,
      last_event_age_ms: 10,
      max_event_delivery_ms: 15,
    },
    position_trace: {
      before: [0, 0],
      after_placement: [10, 20],
      after_confirmation: null,
      after_clamp: [12, 20],
    },
    ...overrides,
  };
}

describe('startup-verification 分支覆盖', () => {
  it('覆盖全空可选字段、有效失败样本及非空回退路径', () => {
    const sample = (os_error: number | null) => ({
      client: [800, 600],
      visible_size: [810, 630],
      visible_delta: [-5, 4],
      outer_delta: [0, 0],
      size_delta: [0, 0],
      os_error,
    });
    const minimal = parseStartupVerification(
      makeVerification({
        last_client: null,
        confirmation: null,
        position_failure: { code: 'position-timeout', samples: [sample(null), sample(5)] },
      }),
    );
    expect(minimal?.lastClient).toBeNull();
    expect(minimal?.confirmation).toBeNull();
    expect(minimal?.positionFailure?.samples.map((item) => item.os_error)).toEqual([null, 5]);

    const fallback = parseStartupVerification(
      makeVerification({
        confirmation: { requested_ms: 750, used_ms: null, fallback: 'position-unconfirmed' },
      }),
    );
    expect(fallback?.confirmation).toEqual({
      requested_ms: 750,
      used_ms: null,
      fallback: 'position-unconfirmed',
    });
  });

  it('覆盖所有确认字段异常校验抛错分支', () => {
    const arrWithStage = Object.assign([], { stage: 'complete' });
    const badSample = {
      client: [800, 600],
      visible_size: [800, 600],
      visible_delta: [0, 0],
      outer_delta: [0, 0],
      size_delta: [0, 0],
      os_error: 0x1_0000_0000,
    };
    expect(() => parseStartupVerification(arrWithStage)).toThrow('确认诊断无效');
    expect(() => parseStartupVerification(makeVerification({ size_confirmed: 'yes' }))).toThrow(
      '确认状态无效',
    );
    expect(() => parseStartupVerification(makeVerification({ last_client: [800, -1] }))).toThrow(
      '确认像素无效',
    );
    expect(() =>
      parseStartupVerification(
        makeVerification({ confirmation: { requested_ms: 750, used_ms: 600, fallback: null } }),
      ),
    ).toThrow('快速确认状态矛盾');
    expect(() =>
      parseStartupVerification(
        makeVerification({
          confirmation: { requested_ms: 600, used_ms: 600, fallback: 'size-changed' },
        }),
      ),
    ).toThrow('快速确认状态矛盾');
    expect(() =>
      parseStartupVerification(
        makeVerification({ position_failure: { code: 'position-timeout', samples: 'bad' } }),
      ),
    ).toThrow('位置失败样本无效');
    expect(() =>
      parseStartupVerification(
        makeVerification({ position_failure: { code: 'position-timeout', samples: [badSample] } }),
      ),
    ).toThrow('系统错误码无效');
  });
});

describe('startup-diagnostics 分支覆盖', () => {
  it('覆盖布尔校验、资源开关矛盾、空延迟与位移对解析分支', () => {
    const valid = parseStartupDiagnostics(makeDiagnostics());
    expect(valid.status).toBe('valid');
    expect(valid.observation?.last_event_age_ms).toBe(10);
    expect(valid.trace?.after_confirmation).toBeNull();

    const base = makeDiagnostics();
    const nullLatency = parseStartupDiagnostics(
      makeDiagnostics({
        observation: {
          ...(base.observation as Record<string, unknown>),
          last_event_age_ms: null,
          max_event_delivery_ms: null,
        },
      }),
    );
    expect(nullLatency.observation?.last_event_age_ms).toBeNull();
    expect(nullLatency.observation?.max_event_delivery_ms).toBeNull();

    expect(
      parseStartupDiagnostics(
        makeDiagnostics({
          resources: { ...(base.resources as Record<string, unknown>), enabled: 'true' },
        }),
      ),
    ).toEqual({ status: 'invalid' });
    expect(
      parseStartupDiagnostics(
        makeDiagnostics({
          resources: {
            ...(base.resources as Record<string, unknown>),
            enabled: false,
            available: true,
          },
        }),
      ),
    ).toEqual({ status: 'invalid' });

    expect(parseMovementTiming({ offsets: 'invalid' })).toBeUndefined();
    expect(
      parseMovementTiming({ offsets: Array.from({ length: 51 }, () => [0, 0]) }),
    ).toBeUndefined();
  });
});

describe('custom-window-positions 分支覆盖', () => {
  it('覆盖逆向横向顺序、上移出界保护与震荡回滚原坐标分支', () => {
    const upperOutOfBounds: PositionedWindow[] = [
      { x: 50, y: 190, width: 300, height: 220, borderTop: 8, borderBottom: 8 },
      { x: 0, y: 2, width: 300, height: 210, borderTop: 8, borderBottom: 8 },
    ];
    expect(resolveCustom(upperOutOfBounds, { width: 1000, height: 600 })[1].y).toBe(2);

    const oscillating: PositionedWindow[] = [
      { x: 0, y: 0, width: 300, height: 200, borderTop: 6, borderBottom: 6 },
      { x: 0, y: 410, width: 300, height: 200, borderTop: 6, borderBottom: 6 },
      { x: 0, y: 197, width: 300, height: 220, borderTop: 6, borderBottom: 6 },
    ];
    expect(resolveCustom(oscillating, { width: 1000, height: 800 })[2].y).toBe(197);
  });
});
