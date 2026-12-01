/**
 * Build-time stand-in for `@atlaskit/feature-gate-js-client/feature-gates` (vite.config.ts aliases
 * it). Its one caller in the Custom UI bundles is `resolveBooleanFlag` in
 * `@atlaskit/platform-feature-flags`, which calls `checkGate` only. Nothing in a Forge iframe starts
 * Statsig, so the real client fails its own "ready" check and returns false for every gate. This
 * returns the same false without shipping the client and its Statsig SDK (about a fifth of the
 * panel bundle).
 */
const FeatureGates = {
  checkGate: (_gate: string): boolean => false,
};

export default FeatureGates;
