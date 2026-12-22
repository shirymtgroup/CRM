---
paths:
  - ".github/workflows/**"
  - "package.json"
  - "apps/*/package.json"
  - "packages/*/package.json"
  - "tools/*/package.json"
---

# Workflows and dependencies

- `ci.yml` deploys: on `main` its last jobs change the live database and the live app. Keep the order backup, migrations,
  agent server, web app, and keep every check in `needs` of `deploy-gate`.
- Values reach a script through `env`. Tools run with `npx` have an exact version, the same in every workflow.
- A new workspace script `test`, `typecheck` or `lint` also goes into `ci.yml` and the root `verify` scripts.
- Run `npx npm@11 install` after changing dependencies: npm 10 drops fields from the lockfile.
- The root `npm test` is the old app's; leave its name alone until the old app goes.
