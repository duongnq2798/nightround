import { describe, expect, it } from 'vitest';
import {
  parseSettings,
  parseSetup,
  SCAN_WINDOWS,
  SEEDING_LEASE_MS,
  seedingActive,
  seedingActiveFor,
} from '../../src/domain/settings';

describe('parseSettings', () => {
  it('reads Plan 3 values and fills the Plan 4 defaults', () => {
    const settings = parseSettings({
      protectedProjects: ['NRT'],
      reviewers: ['acc-1'],
      dailyLlmCap: 300,
    });
    expect(settings).toEqual({
      protectedProjects: ['NRT'],
      reviewers: ['acc-1'],
      dailyLlmCap: 300,
      scanWindowDays: 90,
      lotThreshold: 3,
      reportingRegimes: ['FDA', 'EU_MDR'],
    });
  });
  it('reads the Reporting regimes setting in the FDA, EU MDR order, both by default', () => {
    expect(parseSettings({ reportingRegimes: ['EU_MDR'] }).reportingRegimes).toEqual(['EU_MDR']);
    expect(parseSettings({ reportingRegimes: ['EU_MDR', 'FDA'] }).reportingRegimes).toEqual([
      'FDA',
      'EU_MDR',
    ]);
    // A list the app never writes keeps the default and leaves the other settings alone.
    expect(parseSettings({ protectedProjects: ['NRT'], reportingRegimes: ['TGA'] })).toMatchObject({
      protectedProjects: ['NRT'],
      reportingRegimes: ['FDA', 'EU_MDR'],
    });
    expect(parseSettings({ reportingRegimes: [] }).reportingRegimes).toEqual(['FDA', 'EU_MDR']);
  });
  it('falls back to the defaults for a window that is not offered', () => {
    expect(parseSettings({ scanWindowDays: 45 }).scanWindowDays).toBe(90);
    expect(SCAN_WINDOWS).toEqual([30, 90, 365]);
  });
  it('keeps an offered window and a lot threshold in range, and rejects one out of range', () => {
    expect(parseSettings({ scanWindowDays: 365, lotThreshold: 50 })).toMatchObject({
      scanWindowDays: 365,
      lotThreshold: 50,
    });
    expect(parseSettings({ lotThreshold: 0 }).lotThreshold).toBe(3);
    expect(parseSettings({ lotThreshold: 51 }).lotThreshold).toBe(3);
  });
});

describe('parseSetup', () => {
  it('reads the Plan 3 value with the new defaults', () => {
    expect(parseSetup({ seedingInProgress: true })).toEqual({
      seedingInProgress: true,
      seedingUntil: null,
      demo: null,
      devices: null,
    });
    expect(parseSetup(undefined).seedingInProgress).toBe(false);
  });
  it('reads a device registry choice and a demo record', () => {
    const setup = parseSetup({
      demo: { projectKey: 'CORV', loaded: 20, total: 412, finishedAt: null },
      devices: { registry: 'sql', reason: 'Assets not available' },
    });
    expect(setup.demo?.total).toBe(412);
    expect(setup.devices?.registry).toBe('sql');
  });
});

describe('seedingActive', () => {
  const until = '2026-12-01T10:00:00.000Z';
  const at = (iso: string) => new Date(iso);
  it('counts a flag with no time, as Plan 3 wrote it', () => {
    expect(seedingActive(parseSetup({ seedingInProgress: true }), at(until))).toBe(true);
  });
  it('counts until seedingUntil and not 1 ms after', () => {
    const setup = parseSetup({ seedingInProgress: true, seedingUntil: until });
    expect(seedingActive(setup, at('2026-12-01T09:59:59.999Z'))).toBe(true);
    expect(seedingActive(setup, at(until))).toBe(false);
    expect(seedingActive(setup, at('2026-12-01T10:00:00.001Z'))).toBe(false);
  });
  it('is false when the flag is off, whatever the time', () => {
    const setup = parseSetup({
      seedingInProgress: false,
      seedingUntil: '2030-01-01T00:00:00.000Z',
    });
    expect(seedingActive(setup, at(until))).toBe(false);
  });
  it('has a 2 minute lease', () => {
    expect(SEEDING_LEASE_MS).toBe(120_000);
  });
});

describe('seedingActiveFor', () => {
  const until = '2026-12-01T10:00:00.000Z';
  const now = new Date('2026-12-01T09:59:00.000Z');
  const load = parseSetup({
    seedingInProgress: true,
    seedingUntil: until,
    demo: { projectKey: 'CORV', loaded: 20, total: 400, finishedAt: null },
  });
  it('pauses only the demo project while a load runs', () => {
    expect(seedingActiveFor(load, 'CORV', now)).toBe(true);
    expect(seedingActiveFor(load, 'NRT', now)).toBe(false);
  });
  it('is false for the demo project once the lease ends', () => {
    expect(seedingActiveFor(load, 'CORV', new Date(until))).toBe(false);
  });
  it('keeps the global meaning for Plan 3 data, which has no demo project', () => {
    expect(seedingActiveFor(parseSetup({ seedingInProgress: true }), 'NRT', now)).toBe(true);
  });
});
