import type { Jira } from './http';

export type Args = Record<string, unknown>;
export type Op = (jira: Jira, args: Args) => Promise<unknown>;

export function str(args: Args, name: string): string {
  const value = args[name];
  if (typeof value !== 'string' || value.trim() === '') {
    throw new Error(`Missing string argument "${name}"`);
  }
  return value.trim();
}

export function num(args: Args, name: string, fallback: number): number {
  const value = args[name];
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

export const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
