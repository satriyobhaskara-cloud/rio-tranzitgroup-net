# Rio’s Workshop

A responsive sign-in page and workshop handbook for ExFlow invoices, PO receipts and stock orders. The bus illustration is inline SVG. The offline preview uses sample checklists and makes no requests to the workshop systems.

## Open the preview

With Node.js 20 or later, run these commands from the repository root.

```sh
node scripts/build.mjs preview
node test/check.mjs
```

Open `preview/index.html` in a browser. Select **Preview handbook** to try the three tasks. Use **Exit preview** to return. The preview builds with Node alone.

## Edit the site

- [Entrance](src/entrance.html) and [entrance styles](src/entrance.css) control the sign-in page.
- [Workshop illustration](src/workshop.svg), [brand mark](src/mark.svg) and [shared styles](src/base.css) define the visual identity.
- [Handbook shell](src/handbook.html) and [handbook styles](src/handbook.css) frame the authenticated content.
- [Sample content](src/preview.html) appears only in the offline preview.

For optional browser checks, install Playwright and Chromium in a development environment. Run `node test/layout.cjs` to test navigation and widths from 320 to 1440 pixels. Set `CHROME_BIN` to use an installed Chrome executable.

## Build for the existing deployment

Use a trusted copy of the two original page templates from the site owner. Keep them in a private directory outside Git. Name them `index.html` and `handbook.html`. They must contain the existing Firebase browser scripts. Review the scripts before building because the release includes them verbatim.

```sh
node scripts/build.mjs preview
node scripts/build.mjs release ../original-pages
node test/check.mjs ../original-pages
node test/layout.cjs --release
```

The last command uses Playwright with simulated sign-in and sample data. It blocks external requests. The checks compare the original scripts with the release and exercise both page routes.

The build writes two HTML pages and an optional [Worker helper](scripts/worker.mjs) to `dist/`. Keep the originals, generated release and deployment settings out of Git. The helper exports `handleWorkshop(request)` for an existing Worker. It returns a response for GET and HEAD on the two page routes and returns null for other requests. Preserve the existing host checks, access controls, headers and fallback routes.

Publishing source does not change hosting. Before deploying, retain the current deployment for rollback. Verify sign-in, sign-out, the three handbook views and live readouts in a private preview without triggering a workflow. Restore the previous deployment if checks fail.
