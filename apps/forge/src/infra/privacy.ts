import { privacy } from '@forge/api';
import type { AccountReporter } from '../ports';

/**
 * Atlassian's Personal data reporting API (scope report:personal-data). The helper posts to
 * /app/report-accounts as the app, resolves to [] on 204, and rejects with the Response on any
 * status other than 200 or 204.
 */
export const forgeAccountReporter: AccountReporter = {
  report: (accounts) =>
    privacy.reportPersonalData(
      accounts.map(({ accountId, updatedAt }) => ({ accountId, updatedAt })),
    ),
};
