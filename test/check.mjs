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
  const original = read(input,file);
  const result = read(root,'dist',file);
  const scripts = original.slice(original.indexOf('<script src='),original.lastIndexOf('</script>')+9);
  assert.ok(result.includes(scripts),'Runtime changed in '+file);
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
