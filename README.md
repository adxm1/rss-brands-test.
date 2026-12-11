# Red Star Seed Supply: brands test site

Test site only. It deploys to the Netlify project **phenomenal-lebkuchen-65dd74**. Never link this repo to the live **redstarseed** project.

- `site/`: the website (static pages, images, `_redirects`).
- `src/account.ts`: account script for `/account` and the basket, built into `site/js/account.js` by `npm run build`.
- `netlify/functions/`: `/api/account` (saved details) and `/api/orders` (order request history), stored in Netlify Blobs.
- `netlify.toml`: build settings and security headers. The CSP hashes must match the inline `<style>` and `<script>` used on every page.

Each push to `main` deploys automatically. Don't upload zips to the test project any more: a manual upload has no functions.

Netlify Identity must be enabled on the test project (Project configuration > Identity).
