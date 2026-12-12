import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Script } from 'node:vm';

const root = fileURLToPath(new URL('../',import.meta.url));
const read = (...args) => readFileSync(join(...args),'utf8');
const input = process.argv[2];
for (const file of ['index.html','handbook.html']) {
  const html = read(root,'preview',file);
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
  const icon = result.match(/<link rel="icon"[^>]*base64,([^"]+)"/);
  assert.ok(icon && Buffer.from(icon[1],'base64').toString().includes('<svg class="star"'));
  assert.match(result,/<title>[^<]*AKL Workshop/);
  assert.match(result,/class="identity"[^>]*>[\s\S]*?<\/svg>\s*AKL Workshop/);
  if (file==='index.html') {
    assert.match(result,/Welcome <span>AKL Workshop<\/span>/);
    const guide = result.match(/<p class="guide">Guide to <span role="img" aria-label="eight stars">([\s\S]*?)<\/span><\/p>/);
    assert.ok(guide);
    assert.equal((guide[1].match(/<i class="star"/g)||[]).length,8);
    const png = result.match(/data:image\/png;base64,([^"]+)/);
    assert.ok(png && Buffer.from(png[1],'base64').equals(readFileSync(join(root,'src','star.png'))));
    assert.doesNotMatch(guide[1], /8 STARS|Eight STARS/);
    assert.match(result,/<text [^>]*>AKL Workshop<\/text>/);
    assert.match(result,/Auckland <time id="clock">/);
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
    assert.doesNotMatch(result,/\.(set|update|delete|add)\(/);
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
console.log(input ? 'Preview, production scripts and Worker routes passed.' : 'Offline preview passed.');
