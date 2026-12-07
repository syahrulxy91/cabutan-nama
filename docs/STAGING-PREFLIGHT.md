# CabutNama V2.0 — staging preparation

This branch only prepares a staging-specific build. No Firebase project, billing, cloud resources, hosting, database or production settings have been changed.

## Required owner-approved configuration

- A separate project ID matching `cabutan-nama-staging` or a suffixed variant (max 30 characters).
- Default Hosting site and Auth domain for that exact project.
- Firebase web configuration from the actual registered staging app (projectId, apiKey, authDomain, messagingSenderId, appId, optional storageBucket).
- Read-only confirmation of project number, app registration and key ownership through the authorized Firebase account. Local structural checks cannot prove these belong together in Google Cloud.
- Separate approval for billable Blaze resources, deployment, IAM, Firestore, Google Auth and App Check. Do not use real participant data.
- Optional staging reCAPTCHA Enterprise site key for the initial build; signed-token QA requires the real staging key and an authorized enforcement test.

## Build only

Use a clean isolated checkout and Node 24 for web dependencies. Keep Node 22 for Functions dependencies.

Set these environment variables using your shell:
- CABUT_STAGING_PROJECT_ID = exact owner-approved staging ID
- CABUT_STAGING_CONFIG_FILE = absolute path to actual Firebase web config JSON (outside Git)
- CABUT_STAGING_APP_CHECK_SITE_KEY = staging public reCAPTCHA Enterprise site key, when configured

Run:
```sh
npm ci --engine-strict
node --test scripts/staging-config.test.mjs
node scripts/build-staging.mjs
```

Outputs: `dist-staging/` and `firebase.staging.generated.json`. These are ignored by Git. Build refuses to overwrite existing outputs; use a fresh isolated checkout for subsequent builds. Production `dist/`, `web/firebase.js`, `scripts/build.mjs`, `firebase.json` and Functions runtime are unchanged. Standard staging domains only; custom domains require a separately reviewed change.

Before ANY deployment, inspect generated Hosting site, bundle and actual web app registration. Verify no production project ID, API key or endpoint is used by the staging browser, including Auth and callable network requests. Validate actual project ID, number, site, rules, environment and billing from authorized CLI access. Use a staging-only identity with no write permission to production. Explicitly target the approved project on every CLI operation; do not rely on active CLI defaults. Do not use the normal production build or configuration for staging deployment.

No automated deployment command is provided by this preparation. Cloud changes require separate owner approval and actual staging credentials. QA-19, QA-20 and QA-23 remain blocked until tested; native build, browser regressions and staging domain/endpoint validation are still required.
