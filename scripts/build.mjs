import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const read = name => readFileSync(join(root,'src',name), 'utf8');
const [, , mode, input] = process.argv;
if (!['preview','release'].includes(mode) || (mode === 'release' && !input))
  throw Error('Run node scripts/build.mjs preview or node scripts/build.mjs release /private/path/firebase-web.json');
const preview = mode === 'preview';
const dir = join(root, preview ? 'preview' : 'dist');
const project = 'rio-tranzitgroup-net';
let config;
if (!preview) {
  const sdk = JSON.parse(readFileSync(resolve(input),'utf8'));
  if (sdk.projectId !== project || sdk.authDomain !== project+'.firebaseapp.com' ||
      !/^1:[0-9]+:web:[a-f0-9]+$/.test(sdk.appId) || !/^[A-Za-z0-9_-]{30,60}$/.test(sdk.apiKey))
    throw Error('Use the web app configuration for '+project);
  config = {projectId:project,authDomain:sdk.authDomain,appId:sdk.appId,apiKey:sdk.apiKey};
}
const starPng = readFileSync(join(root,'src','star.png')).toString('base64');
const favicon = '<link rel="icon" type="image/svg+xml" href="data:image/svg+xml;base64,' +
  Buffer.from(read('star.svg')).toString('base64') + '">';
const output = {};
for (const [name, file] of [['entrance','index.html'],['handbook','handbook.html']]) {
  const entrance = name === 'entrance';
  let html = read(name+'.html')
    .replace('/* base */', () => read('base.css'))
    .replace('/* '+name+' */', () => read(name+'.css'))
    .replace('<!-- favicon -->', () => favicon)
    .replace('/* star-png */', () => 'url("data:image/png;base64,'+starPng+'")')
    .replace('<!-- stars -->', () => '<i class="star" aria-hidden="true"></i>'.repeat(8))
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
    if (entrance) {
      html = html.replace('<a class="btn" id="go" href="/handbook">','<button class="btn" id="go" type="button" disabled>')
        .replace('Sign in with Google</a>','<span>Sign in with Google</span></button>');
    }
    const modules = entrance ? ['app','auth'] : ['app','auth','firestore'];
    runtime = modules.map(mod => '<script src="https://www.gstatic.com/firebasejs/10.12.2/firebase-'+mod+'-compat.js"></script>').join('\n');
    const handler = entrance ? 'signInPage' : 'handbookPage';
    runtime += '<script>\n' + read(entrance ? 'login.js' : 'handbook.js') +
      '\ntry {\n  const config = ' + JSON.stringify(config) + ';\n  const app = firebase.initializeApp(config,config.projectId);\n  ' + handler + '(app);\n' +
      '} catch { document.getElementById("' + (entrance ? 'msg' : 'app') + '").textContent = "Could not connect. Check your connection and reload this page."; }\n</script>';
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
