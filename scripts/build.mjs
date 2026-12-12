import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const read = name => readFileSync(join(root,'src',name), 'utf8');
const [, , mode, input] = process.argv;
if (!['preview','release'].includes(mode) || (mode === 'release' && !input))
  throw Error('Run node scripts/build.mjs preview or node scripts/build.mjs release /path/to/original-pages');
const preview = mode === 'preview';
const dir = join(root, preview ? 'preview' : 'dist');
if (!preview && resolve(input) === resolve(dir)) throw Error('Keep the original pages separate from dist.');
const output = {};
for (const [name, file] of [['entrance','index.html'],['handbook','handbook.html']]) {
  const entrance = name === 'entrance';
  let html = read(name+'.html')
    .replace('/* base */', () => read('base.css'))
    .replace('/* '+name+' */', () => read(name+'.css'))
    .replace('<!-- mark -->', () => read('mark.svg'))
    .replace('<!-- workshop -->', () => read('workshop.svg'));
  let runtime = '';
  if (preview) {
    if (entrance) {
      html = html.replace('href="/handbook"', 'href="./handbook.html"')
        .replace(/<svg class="google"[\s\S]*?Sign in with Google/, 'Preview handbook →');
    } else {
      html = html.replace('<p role="status">Loading the handbook…</p>', () => read('preview.html'))
        .replace('Sign out', 'Exit preview');
      runtime = `<script>
        document.getElementById('out').onclick = () => location.href='./index.html';
        function show() {
          const route = location.hash.slice(1);
          const id = ['exflow','receipt','stock'].includes(route) ? route : 'home';
          document.querySelectorAll('.view').forEach(el => el.classList.toggle('on',el.id === id));
          window.scrollTo(0,0);
        }
        addEventListener('hashchange',show);
        show();
      </script>`;
    }
  } else {
    // Preserve the deployed auth and Firestore scripts byte for byte.
    const original = readFileSync(join(input,file),'utf8');
    const start = original.indexOf('<script src="https://www.gstatic.com/firebasejs/');
    const end = original.lastIndexOf('</script>');
    if (start < 0 || end < start) throw Error('Missing Firebase runtime in '+file);
    runtime = original.slice(start,end+9);
    const expected = ['firebase.initializeApp(', 'ADMINS', 'onAuthStateChanged',
      ...(entrance ? ['signInWithPopup', 'handbook'] : ['firebase.firestore()', 'data-run', 'hashchange'])];
    if (!expected.every(token => runtime.includes(token))) throw Error('Review changed runtime in '+file);
  }
  output[file] = html.replace('<!-- runtime -->', () => runtime);
}
mkdirSync(dir,{ recursive:true });
for (const [file,html] of Object.entries(output)) writeFileSync(join(dir,file),html);
console.log('Built '+mode+' pages in '+dir);
if (!preview) {
  const module = readFileSync(join(root,'scripts/worker.mjs'),'utf8')
    .replace('/* pages */ null', () => JSON.stringify(output));
  writeFileSync(join(dir,'workshop.mjs'),module);
}
