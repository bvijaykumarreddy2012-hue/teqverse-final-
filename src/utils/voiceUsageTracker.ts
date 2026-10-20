export interface CommandUsageItem {
  command: string;
  count: number;
  lastUsed?: string;
  [key: string]: any;
}

export function getTopUsedCommands(..._args: any[]): CommandUsageItem[] { return []; }
export function recordCommandUsage(..._args: any[]): void {}
export function resetCommandUsage(..._args: any[]): CommandUsageItem[] { return []; }
export function getCommandUsageMap(..._args: any[]): Record<string, number> { return {}; }
