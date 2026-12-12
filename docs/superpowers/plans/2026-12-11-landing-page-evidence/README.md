# Landing page evidence

- `e1-check.txt`: `npm run check` with the site in the build and its unit tests.
- `e2-e2e.txt`: Playwright and axe on the production build at 390, 768 and 1440 px.
- `e3-lighthouse-local.txt`: Lighthouse mobile, median of 3 runs, local production build.
- `s-390.png`, `s-768.png`, `s-1440.png`: full-page screenshots, reviewed by eye.
- `d1-deploy-preview.txt`: the first deploy (`vercel deploy`, masked). It was meant as a preview, but Vercel assigns a new project's first deployment to production, so this deploy is the live site at https://nightround-app.vercel.app. No separate `d2` production deploy was needed.
- `e4-lighthouse-prod.txt`: Lighthouse mobile, median of 3 runs, against production.
- `e5-headers-prod.txt`: response headers of the production page (CSP, Permissions-Policy, Referrer-Policy, HSTS, nosniff).
- `d3-repo-homepage.txt`: the GitHub repo homepage, set to the site with `gh repo edit --homepage` after the user's yes.
