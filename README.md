# rio-tranzitgroup-net

The AKL Workshop site has a responsive sign-in page and workshop handbook for ExFlow invoices, PO receipts and stock orders. The bus illustration is inline SVG. The offline preview uses sample checklists and makes no requests to the workshop systems.

## Open the preview

With Node.js 20 or later, run these commands from the repository root.

```sh
node scripts/build.mjs preview
node test/check.mjs
```

Open `preview/index.html` in a browser. Select **Preview handbook** to try the three tasks and workshop rules. Use **Exit preview** to return. The preview builds with Node alone.

## Edit the site

- [Entrance](src/entrance.html) and [entrance styles](src/entrance.css) control the sign-in page.
- The [Auckland clock](src/clock.html) appears at the right of the shared header on every page. It follows Pacific/Auckland daylight saving time and refreshes when a tab reopens.
- [Workshop illustration](src/workshop.svg), [brand mark](src/mark.svg), [favicon](src/star.svg) and [shared styles](src/base.css) define the visual identity.
- [Handbook shell](src/handbook.html) and [handbook styles](src/handbook.css) frame the authenticated content.
- [Launchpad navigation](src/launchpad.js) and [launchpad styles](src/launchpad.css) are shared by the preview and signed-in pages. Summary numbers count guide steps and checks, never live records.
- [Sample content](src/preview.html) appears only in the offline preview.

For optional browser checks, install Playwright and Chromium in a development environment. Run `node test/layout.cjs` to test navigation and widths from 320 to 1440 pixels. Set `CHROME_BIN` to use an installed Chrome executable.

## Production sign-in and handbook

[Google sign-in](src/login.js) and the [handbook](src/handbook.js) use one named Firebase app. The project ID, app name and public label all use `rio-tranzitgroup-net`. The sign-in handler is on `rio-tranzitgroup-net.firebaseapp.com`. Configure Google authentication and the production site domain in the same Firebase project.

Firestore security rules enforce access for verified workshop accounts. The browser requests only `handbook/main` from the server. This document contains trusted HTML maintained by project administrators. Keep client writes disabled. ExFlow counts and run requests are paused. The page removes those controls before displaying the checklists. Only restore them after connecting and checking the jobs in this project.

## Build a release

In Firebase Project settings, obtain the registered web app configuration as JSON. Save the configuration outside the repository. The build uses only `projectId`, `authDomain`, `appId` and `apiKey` and checks the project and domain. Browser configuration is included in generated HTML. Never include server credentials, private keys or an admin list.

```sh
node scripts/build.mjs preview
node scripts/build.mjs release ../private/firebase-web.json
node test/check.mjs ../private/firebase-web.json
node test/layout.cjs --release
```

The last command uses simulated sign-in and sample data with external requests blocked. Tests check the app name and domain, sign-in button, checklist layout, single handbook read and absence of writes.

The build writes two pages and an optional [Worker helper](scripts/worker.mjs) to `dist/`. Keep generated releases and hosting settings out of Git. The helper exports `handleWorkshop(request)` for use inside a Worker. Preserve the existing fetch handler, domain, access restrictions, headers and fallback routes. Verify uploaded code and retain the previous version for recovery before shifting traffic.
