import { z } from 'zod';

const AuthMode = z.enum(['ignore', 'presence', 'value-match']);

const AuthEntry = z.union([
  AuthMode.transform(mode => ({ mode })),
  z.object({ mode: AuthMode, accept: z.array(z.string()).optional() }).strict(),
]);

const FailureSpec = z.object({
  error: z.string().optional(),
  status: z.number().int().min(100).max(599).optional(),
  body: z.unknown().optional(),
}).strict();

const OperationConfig = z.object({
  latencyMs: z.number().int().nonnegative().optional(),
  failureRate: z.number().min(0).max(1).optional(),
  onFailure: FailureSpec.optional(),
  status: z.number().int().min(100).max(599).optional(),
  body: z.unknown().optional(),
  error: z.string().optional(),
}).strict();

const ScenarioConfig = z.object({
  defaults: z.object({
    latencyMs: z.number().int().nonnegative().optional(),
    failureRate: z.number().min(0).max(1).optional(),
  }).strict().optional(),
  operations: z.record(OperationConfig).optional(),
}).strict();

export const MockConfigSchema = z.object({
  server: z.object({
    port: z.number().int().min(0).max(65535).default(8080),
    host: z.string().default('127.0.0.1'),
    hotReload: z.boolean().default(false),
  }).strict().default({}),

  state: z.object({
    seed: z.string().optional(),
    snapshot: z.string().optional(),
    randomSeed: z.number().int().default(1),
  }).strict().default({}),

  validation: z.enum(['strict', 'warn', 'off']).default('strict'),

  auth: z.record(AuthEntry).default({}),

  admin: z.object({
    enabled: z.boolean().default(false),
    port: z.number().int().min(0).max(65535).default(8081),
    host: z.string().default('127.0.0.1'),
  }).strict().default({}),

  defaults: z.object({
    latencyMs: z.number().int().nonnegative().default(0),
    failureRate: z.number().min(0).max(1).default(0),
  }).strict().default({}),

  operations: z.record(OperationConfig).default({}),

  scenarios: z.record(ScenarioConfig).default({}),
}).strict();

export type MockConfig = z.infer<typeof MockConfigSchema>;
export type OperationConfigValue = z.infer<typeof OperationConfig>;
export type ScenarioConfigValue = z.infer<typeof ScenarioConfig>;
export type AuthEntryValue = z.infer<typeof AuthEntry>;

export function parseConfig(input: unknown): MockConfig {
  return MockConfigSchema.parse(input);
}
