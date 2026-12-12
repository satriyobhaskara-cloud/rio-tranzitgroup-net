import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Script } from 'node:vm';

const root = fileURLToPath(new URL('../',import.meta.url));
const read = (...args) => readFileSync(join(...args),'utf8');
const input = process.argv[2];
function checkClock(html) {
  assert.equal(html.match(/id="clock"/g)?.length,1);
  assert.match(html,/<span>Auckland<\/span>\s*<time id="clock">/);
  assert.match(html,/timeZone: 'Pacific\/Auckland'/);
}
for (const file of ['index.html','handbook.html']) {
  const html = read(root,'preview',file);
  checkClock(html);
  assert.doesNotMatch(html,/firebase|ADMINS|<[^>]*data-run|https?:\/\/(?!www.w3.org)/i);
  assert.doesNotMatch(html,/<!-- (runtime|workshop|mark) -->/);
  for (const [,js] of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) new Script(js);
  if (file === 'index.html') assert.ok(html.includes('href="./handbook.html"'));
  else for (const section of ['home','exflow','stock','receipt']) {
    assert.ok(html.includes('id="'+section+'"') && html.includes('href="#'+section+'"'));
  }
  if (!input) continue;
  const inputConfig = JSON.parse(read(input));
  const result = read(root,'dist',file);
  checkClock(result);
  const icon = result.match(/<link rel="icon"[^>]*base64,([^"]+)"/);
  assert.ok(icon && Buffer.from(icon[1],'base64').toString().includes('<svg class="star"'));
  assert.match(result,/<title>[^<]*AKL Workshop/);
  assert.match(result,/class="identity"[^>]*>[\s\S]*?<\/svg>\s*AKL Workshop/);
  if (file==='index.html') {
    assert.match(result,/Welcome <span>AKL Workshop<\/span>/);
    assert.ok(result.includes('<p class="guide">YOUR GUIDE TO</p>'));
    assert.doesNotMatch(result, /eight stars|8 STARS|data:image\/png|class="star"/i);
    assert.match(result,/<text [^>]*>AKL Workshop<\/text>/);
    assert.match(result,/<svg class="google"[^>]*>\s*<path fill="currentColor"/);
  }
  const config = JSON.parse(result.match(/const config = (\{[^}]+\});/)[1]);
  assert.equal(config.projectId,'rio-tranzitgroup-net');
  assert.equal(config.authDomain,config.projectId+'.firebaseapp.com');
  for (const field of ['projectId','appId','apiKey','authDomain'])
    assert.ok(config[field]===inputConfig[field],field+' differs from the web app');
  assert.match(result,/firebase\.initializeApp\(config,config\.projectId\)/);
  assert.doesNotMatch(result,/ADMINS|@gmail\.com|\.doc\(['"](?:live|run)['"]\)|\.signInWithRedirect/);
  if (file==='index.html') assert.match(result,/auth\.signInWithPopup/);
  else {
    assert.match(result,/doc\('main'\)\.get\(\{source:'server'\}\)/);
    assert.match(result,/run requests are paused/);
    const store = read(root,'src','repair-store.js');
    assert.ok(result.includes(store));
    assert.doesNotMatch(result.replace(store,''),/\.(set|update|delete|add)\(/);
    assert.match(store,/collection\('foxtrotRepairs'\)/);
    assert.doesNotMatch(store,/\.(delete|update|add)\(/);
    assert.match(result,/nav:'Foxtrot'/);
  }
  assert.doesNotMatch(result,/Sample checklist|Exit preview|Preview handbook/);
  assert.ok(result.includes(file==='index.html'?'id="go"':'id="out"'));
  for (const [,js] of result.matchAll(/<script>([\s\S]*?)<\/script>/g)) new Script(js);
  const {handleWorkshop} = await import('../dist/workshop.mjs');
  const url = 'https://example.org'+(file==='index.html'?'/':'/handbook?v=1');
  const response = handleWorkshop(new Request(url));
  assert.equal(response.status,200);
  assert.ok(await response.text() === result);
  assert.equal(response.headers.get('cache-control'),'no-store');
  assert.equal(handleWorkshop(new Request(url,{method:'HEAD'})).body,null);
  assert.equal(handleWorkshop(new Request(url,{method:'POST'})),null);
  assert.equal(handleWorkshop(new Request('https://example.org/other')),null);
}
if (input) {
  const {handleWorkshop} = await import('../dist/workshop.mjs');
  for (const [path,file] of [['/outlook-callback','outlook-callback.html'],['/outlook-msal.js','outlook-msal.js']]) {
    const response = handleWorkshop(new Request('https://example.org'+path));
    assert.ok(await response.text()===read(root,'dist',file));
    assert.equal(response.headers.get('referrer-policy'),'no-referrer');
    assert.equal(response.headers.has('cross-origin-opener-policy'),false);
  }
}
console.log(input ? 'Preview, production scripts and Worker routes passed.' : 'Offline preview passed.');
