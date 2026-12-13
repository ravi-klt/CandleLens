export interface Bar {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  revision: number;
}

export interface Scenario {
  time: number;
  entry: number;
  stop: number;
  target: number;
  risk: number;
}

export interface ScenarioResult {
  direction: 'LONG' | 'SHORT';
  ratio: number;
  quantity: number;
  riskPct: number;
  outcome: string;
  bars: number;
  outcomeTime?: number;
}

export interface State {
  status: string;
  follow: boolean;
  size: number;
  stats: Record<string, number>;
  scenario: ScenarioResult | null;
}

export interface Chart {
  setHistory(rows: Bar[]): void;
  pushUpdate(bar: Bar): boolean;
  setSeries(symbol: string, rows: Bar[]): void;
  setTimeframe(ms: number): void;
  setIntegrity(enabled: boolean): void;
  setScenario(s: Scenario | null): void;
  setStatus(s: string): void;
  goLive(): void;
  zoom(factor: number): void;
  resize(width?: number, height?: number): void;
  destroy(): void;
}

export function createChart(
  host: HTMLElement,
  options?: {
    base?: number;
    capacity?: number;
    symbol?: string;
    onState?: (state: State) => void;
  },
): Chart;
