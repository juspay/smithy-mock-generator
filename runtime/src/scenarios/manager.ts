import type { MockConfig } from '../config/schema';

export class ScenarioManager {
  private active: string | undefined;

  constructor(private config: MockConfig) {}

  updateConfig(config: MockConfig): void {
    this.config = config;
    if (this.active && !(this.active in config.scenarios)) this.active = undefined;
  }

  listScenarios(): string[] {
    return Object.keys(this.config.scenarios);
  }

  getActive(): string | undefined {
    return this.active;
  }

  setActive(name: string | undefined): void {
    if (name === undefined) { this.active = undefined; return; }
    if (!(name in this.config.scenarios)) throw new Error(`unknown scenario: ${name}`);
    this.active = name;
  }

  resolveRequestScenario(headerValue: string | undefined): string | undefined {
    if (headerValue && headerValue in this.config.scenarios) return headerValue;
    return this.active;
  }
}
