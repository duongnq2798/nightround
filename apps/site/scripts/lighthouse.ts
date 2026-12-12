// Lighthouse, mobile (the default config), median of 3 runs, against the local production build
// or a URL. Fails on any score under 100, LCP over 1.5 s, CLS over 0 or TBT over 50 ms.
// Usage: npm run site:lighthouse            (serves dist/ with the vercel.json headers)
//        npm run site:lighthouse -- <url>
import { chromium } from '@playwright/test';
import lighthouse from 'lighthouse';
import { PORT, startServer } from './serve.ts';

const CATEGORIES = ['performance', 'accessibility', 'best-practices', 'seo'] as const;
const RUNS = 3;
const DEBUG_PORT = 9333;
const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] as number;

const target = process.argv[2];
const server = target ? null : await startServer();
const url = target ?? `http://127.0.0.1:${PORT}/`;
const browser = await chromium.launch({
  channel: 'chromium',
  args: [`--remote-debugging-port=${DEBUG_PORT}`],
});
const scores: Record<string, number[]> = Object.fromEntries(CATEGORIES.map((c) => [c, []]));
const lcp: number[] = [];
const cls: number[] = [];
const tbt: number[] = [];
try {
  for (let i = 0; i < RUNS; i++) {
    const result = await lighthouse(url, {
      port: DEBUG_PORT,
      output: 'json',
      logLevel: 'error',
      onlyCategories: [...CATEGORIES],
    });
    if (!result) throw new Error('lighthouse returned no result');
    const { lhr } = result;
    for (const c of CATEGORIES) scores[c]?.push(Math.round((lhr.categories[c]?.score ?? 0) * 100));
    lcp.push(lhr.audits['largest-contentful-paint']?.numericValue ?? Number.POSITIVE_INFINITY);
    cls.push(lhr.audits['cumulative-layout-shift']?.numericValue ?? Number.POSITIVE_INFINITY);
    tbt.push(lhr.audits['total-blocking-time']?.numericValue ?? Number.POSITIVE_INFINITY);
  }
} finally {
  await browser.close();
  server?.close();
}

const summary = {
  target: target ? url : 'local production build',
  runs: RUNS,
  ...Object.fromEntries(CATEGORIES.map((c) => [c, median(scores[c] ?? [])])),
  lcpMs: Math.round(median(lcp)),
  cls: median(cls),
  tbtMs: Math.round(median(tbt)),
} as Record<string, number | string>;
console.log(JSON.stringify(summary, null, 2));

const failures = [
  ...CATEGORIES.filter((c) => Number(summary[c]) < 100).map((c) => `${c} ${summary[c]} < 100`),
  ...(Number(summary.lcpMs) > 1500 ? [`LCP ${summary.lcpMs} ms > 1500 ms`] : []),
  ...(Number(summary.cls) > 0 ? [`CLS ${summary.cls} > 0`] : []),
  ...(Number(summary.tbtMs) > 50 ? [`TBT ${summary.tbtMs} ms > 50 ms`] : []),
];
if (failures.length > 0) {
  console.error(`lighthouse: budget missed: ${failures.join('; ')}`);
  process.exitCode = 1;
}
