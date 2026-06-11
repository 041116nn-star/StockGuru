export interface RequestStep {
  label: string;
  ok: boolean;
  detail: string;
  ms: number;
}

export interface RequestEntry {
  id: string;
  question: string;
  ts: string;
  ms: number;
  ok: boolean;
  steps: RequestStep[];
}

const logs: RequestEntry[] = [];

export function logRequest(entry: RequestEntry): void {
  logs.unshift(entry);
  if (logs.length > 20) logs.pop();
}

export function getLogs(): RequestEntry[] {
  return logs;
}
