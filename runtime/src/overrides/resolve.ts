import type { MockConfig } from '../config/schema';
import type { OverrideRegistry, Override } from './registry';

export interface ResolvedOverride {
  latencyMs: number;
  failureRate: number;
  onFailure?: Override['onFailure'];
  body?: unknown;
  error?: string;
  status?: number;
}

export function resolveOverride(
  registry: OverrideRegistry,
  config: MockConfig,
  op: string,
  scenario: string | undefined,
): ResolvedOverride {
  const fromOp = scenario ? registry.get(op, scenario) ?? registry.get(op, undefined) : registry.get(op, undefined);
  const scenarioDefaults = scenario ? config.scenarios[scenario]?.defaults : undefined;

  return {
    latencyMs: fromOp?.latencyMs ?? scenarioDefaults?.latencyMs ?? config.defaults.latencyMs,
    failureRate: fromOp?.failureRate ?? scenarioDefaults?.failureRate ?? config.defaults.failureRate,
    ...(fromOp?.onFailure ? { onFailure: fromOp.onFailure } : {}),
    ...(fromOp?.body !== undefined ? { body: fromOp.body } : {}),
    ...(fromOp?.error ? { error: fromOp.error } : {}),
    ...(fromOp?.status !== undefined ? { status: fromOp.status } : {}),
  };
}
