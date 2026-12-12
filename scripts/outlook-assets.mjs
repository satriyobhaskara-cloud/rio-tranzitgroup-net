import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Script } from 'node:vm';
import { build } from 'esbuild';

const root = fileURLToPath(new URL('../', import.meta.url));
const dist = join(root,'dist');
// Both MSAL packages contribute code. Retain their MIT licence in each asset.
const browser = createRequire(import.meta.url).resolve('@azure/msal-browser');
const common = createRequire(browser).resolve('@azure/msal-common');
const licences = new Set([browser,common].map(entry =>
  readFileSync(join(dirname(entry),'../LICENSE'),'utf8').trim()
));
const banner = [...licences].map(text => `/*!\n${text}\n*/`).join('\n');

async function bundle(contents) {
  const {outputFiles} = await build({
    stdin:{contents,resolveDir:root,loader:'js'},
    platform:'browser',format:'iife',target:'es2020',bundle:true,minify:true,
    supported:{'inline-script':false},legalComments:'eof',banner:{js:banner},write:false
  });
  const code = outputFiles[0].text;
  new Script(code);
  return code;
}
const client = await bundle(`
  import {PublicClientApplication} from '@azure/msal-browser';
  window.workshopMsal = {PublicClientApplication};
`);
// The registered popup callback contains only the Microsoft redirect bridge.
// Serve without Cross-Origin-Opener-Policy, including on the silent iframe path.
const bridge = await bundle(`
  import {broadcastResponseToMainFrame} from '@azure/msal-browser/redirect-bridge';
  broadcastResponseToMainFrame().catch(() => {
    document.getElementById('status').textContent =
      'Microsoft sign-in could not finish. Close this window and reconnect from the workshop.';
  });
`);
if (/<\/script|<!--/i.test(bridge)) throw Error('Unsafe inline script in the Microsoft callback.');
const hash = createHash('sha256').update(bridge).digest('base64');
const callback = `<!doctype html>
<html lang="en-NZ">
<head>
  <meta charset="utf-8">
  <meta name="referrer" content="no-referrer">
  <meta name="robots" content="noindex,nofollow">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'sha256-${hash}'; base-uri 'none'; form-action 'none'">
  <title>Microsoft sign-in</title>
</head>
<body>
  <p id="status" role="status">Finishing Microsoft sign-in…</p>
  <script>${bridge}</script>
</body>
</html>
`;
mkdirSync(dist,{recursive:true});
writeFileSync(join(dist,'outlook-msal.js'),client);
writeFileSync(join(dist,'outlook-callback.html'),callback);
console.log('Built dist/outlook-msal.js and dist/outlook-callback.html');
