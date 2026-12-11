/** The one place that names the site's own host. Derived from it: astro.config.mjs `site`, ALLOWED_HOSTS, the deploy mask keep-rule (checked in test/host.test.ts). */
export const SITE_HOST = 'nightround-app.vercel.app';
export const SITE_URL = `https://${SITE_HOST}`;

/** Every outside link on the page. Test: test/figures.test.ts and the built-site host check. */
export const REPO = 'https://github.com/duongnq2798/nightround';

export const blob = (path: string): string => `${REPO}/blob/main/${path}`;

export const LINKS = {
  repo: REPO,
  installLink: `${REPO}/issues/new?title=Installation%20link&labels=question`,
  judges: blob('docs/judges.md'),
  privacy: blob('docs/privacy.md'),
  licence: blob('LICENSE'),
  devpost: 'https://devpost.com/software/nightround',
  video: 'https://youtu.be/ZVhrakYph78',
  fdaLetter:
    'https://www.fda.gov/inspections-compliance-enforcement-and-criminal-investigations/warning-letters/beta-bionics-inc-717927-01282026',
  /** Set to the listing URL once Atlassian approves it; the Install section switches by itself. */
  marketplace: null as string | null,
};

export const ALLOWED_HOSTS: readonly string[] = [
  'github.com',
  'devpost.com',
  'youtu.be',
  'www.fda.gov',
  'marketplace.atlassian.com',
  SITE_HOST,
];
