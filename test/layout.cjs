// Optional browser regression checks. All remote requests are blocked.
const {chromium} = require('playwright');
const assert = require('node:assert/strict');
const {pathToFileURL} = require('node:url');
const {resolve} = require('node:path');
const pageURL = (folder,file) => pathToFileURL(resolve(__dirname,'..',folder,file)).href;

// Runs in the isolated test page. No real Firebase SDK or credentials are used.
function mockFirebase() {
  const calls = window.testCalls = {apps:[], reads:[], writes:[], popups:[]};
  const signedOut = new URLSearchParams(location.search).has('signedOut');
  const user = signedOut ? null : {
    email:'workshop-test@example.invalid', uid:'workshop-test', emailVerified:true,
    providerData:[{providerId:'google.com'}]
  };
  const html = `
    <div class="view" id="home"><a href="#exflow">Review</a></div>
    <div class="view" id="exflow">
      <style>.st{display:grid;grid-template-columns:44px 1fr}.st:not(:last-child):after{content:""}</style>
      <div class="xf">
        <section class="xh">
          <span data-live="toApprove">–</span>
          <button data-run>Run</button><p data-runstate>Ready</p>
        </section>
        <ol><li>Check the invoice</li></ol>
      </div>
      <a href="#receipt">Receipt</a>
    </div>
    <div class="view" id="receipt"><ol class="st"><li>First</li><li>Second</li></ol><p>Note</p></div>`;
  class GoogleAuthProvider {
    setCustomParameters() { return this; }
  }
  const auth = {
    currentUser:user,
    onAuthStateChanged(listener) {
      queueMicrotask(()=>listener(this.currentUser));
      return ()=>{};
    },
    async signInWithPopup(provider) {
      calls.popups.push(provider instanceof GoogleAuthProvider);
      throw Object.assign(new Error('Popup closed'),{code:'auth/popup-closed-by-user'});
    },
    async signOut() { this.currentUser = null; }
  };
  const db = {
    collection(collection) {
      return {doc(id) {
        const path = collection+'/'+id;
        const write = async ()=>{ calls.writes.push(path); throw Error('Unexpected write'); };
        return {
          async get() {
            calls.reads.push(path);
            if (!auth.currentUser || path !== 'handbook/main') {
              throw Object.assign(new Error('Access denied'),{code:'permission-denied'});
            }
            return {exists:true,data:()=>({html})};
          },
          set:write, update:write, delete:write
        };
      }};
    }
  };
  window.firebase = {
    auth:{GoogleAuthProvider},
    initializeApp(config,name) {
      calls.apps.push([name,config.projectId,config.authDomain]);
      return {name,options:config,auth:()=>auth,firestore:()=>db};
    }
  };
}

async function checkCalls(page,reads = [],popups = []) {
  const name = 'rio-tranzitgroup-net';
  assert.deepEqual(await page.evaluate(()=>window.testCalls),{
    apps:[[name,name,name+'.firebaseapp.com']], reads, writes:[], popups
  });
}

async function check() {
  const browser = await chromium.launch({executablePath:process.env.CHROME_BIN || undefined});
  try {
    for (const [width,height] of [[320,568],[390,844],[768,1024],[820,780],[1440,900]]) {
      const page = await browser.newPage({viewport:{width,height},reducedMotion:'reduce'});
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      await page.route('**/*',r=>r.request().url().startsWith('file:') ? r.continue() : r.abort());
      const fits = async () => assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth),'Overflow at '+width);
      await page.goto(pageURL('preview','index.html'));
      await fits();
      await page.locator('#go').click();
      for (const route of ['exflow','receipt','stock']) {
        await page.locator('a[href="#'+route+'"]').click();
        await page.locator('#'+route+'.on').waitFor();
        await fits();
        await page.locator('#'+route+' .back').click();
        await page.locator('#home.on').waitFor();
      }
      await page.locator('#out').click();
      await page.locator('#go').waitFor();
      if (process.argv.includes('--release')) {
        await page.addInitScript(mockFirebase);
        await page.goto(pageURL('dist','index.html')+'?signedOut');
        assert.equal((await page.locator('#go').innerText()).trim(),'Sign in with Google');
        await page.locator('#go').click();
        await checkCalls(page,[],[true]);
        await fits();
        await page.goto(pageURL('dist','index.html'));
        assert.equal((await page.locator('#go').innerText()).trim(),'Open handbook');
        await checkCalls(page);
        await fits();
        await page.goto(pageURL('dist','handbook.html'));
        await page.locator('#home.on a').click();
        const out = page.getByRole('button',{name:'Sign out'});
        assert.ok(await out.isVisible() && await out.isEnabled());
        await page.locator('#exflow.on').waitFor();
        assert.match(await page.locator('#exflow').innerText(),/paused/i);
        assert.equal(await page.locator('#exflow li').innerText(),'Check the invoice');
        assert.equal(await page.locator('[data-live],[data-run],[data-runstate]').count(),0);
        await fits();
        await page.locator('a[href="#receipt"]').click();
        const steps = page.locator('#receipt.on ol.st');
        assert.equal(await steps.evaluate(el=>getComputedStyle(el).display),'block');
        assert.equal(await steps.evaluate(el=>getComputedStyle(el,'::after').content),'none');
        await checkCalls(page,['handbook/main']);
        await fits();
      }
      assert.deepEqual(errors,[]);
      console.log(width+'px passed');
      await page.close();
    }
  } finally { await browser.close(); }
}
check().catch(error=>{console.error(error); process.exitCode=1;});
