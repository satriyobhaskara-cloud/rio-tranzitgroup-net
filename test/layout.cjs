// Optional browser regression checks. All remote requests are blocked.
const {chromium} = require('playwright');
const assert = require('node:assert/strict');
const {pathToFileURL} = require('node:url');
const {resolve} = require('node:path');
const pageURL = (folder,file) => pathToFileURL(resolve(__dirname,'..',folder,file)).href;
const localSite = 'https://workshop.invalid/';

// Runs in the isolated test page. No real Firebase SDK or credentials are used.
function mockFirebase() {
  const calls = window.testCalls = {apps:[], reads:[], writes:[], popups:[]};
  const signedOut = new URLSearchParams(location.search).has('signedOut') || sessionStorage.getItem('signedOut');
  const user = signedOut ? null : {
    email:'workshop-test@example.invalid', uid:'workshop-test', emailVerified:true,
    providerData:[{providerId:'google.com'}]
  };
  const back = '<a class="back" href="#home">Back</a>';
  const html = `
    <div class="view" id="home">
      <div class="hi"><h1>Workshop</h1><p>Choose a task.</p></div>
      <section class="tiles">
        <a class="t a" href="#exflow"><span class="tag">EXFLOW</span><div class="ic"></div>
          <h2>ExFlow invoices</h2><p>Match the invoice.</p><div class="ft">Open steps<span>4 checks</span></div></a>
        <a class="t b" href="#receipt"><span class="tag">RECEIPT</span><div class="ic"></div>
          <h2>PO receipting</h2><p>Check a delivery.</p><div class="ft">Open steps<span>6 steps</span></div></a>
        <a class="t c" href="#stock"><span class="tag">STOCK</span><div class="ic"></div>
          <h2>Stock POs</h2><p>Review stock.</p><div class="ft">Open steps<span>9 steps</span></div></a>
      </section>
      <h3>General rules (every job)</h3>
      <div class="rules">
        <div><b>Check first</b>Confirm before saving.</div>
        <div><b>Check recipients</b>Verify the addresses.</div>
      </div>
    </div>
    <div class="view" id="exflow">
      ${back}
      <style>.st{display:grid;grid-template-columns:44px 1fr}.st:not(:last-child):after{content:""}</style>
      <div class="xf">
        <section class="xh">
          <span data-live="toApprove">–</span>
          <button data-run>Run</button><p data-runstate>Ready</p>
        </section>
        <ol><li>Check the invoice</li></ol>
      </div>
    </div>
    <div class="view" id="receipt">${back}<div class="page"><ol class="st"><li>First</li><li>Second</li></ol><p>Note</p></div></div>
    <div class="view" id="stock">${back}<div class="page"><ol class="st"><li>Review the order</li></ol></div></div>`;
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
    async signOut() { this.currentUser = null; sessionStorage.setItem('signedOut','yes'); }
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

async function checkHandbook(page,width,fits,release) {
  const routes = ['exflow','receipt','stock','rules'];
  async function active(id) {
    await page.locator('#'+id+'.view.on').waitFor();
    assert.equal(await page.locator('.view.on').count(),1);
    assert.equal(await page.locator('#sections a[aria-current="page"]').getAttribute('href'),'#'+id);
    await fits();
  }
  await active('home');
  assert.equal(await page.locator('#home .tiles a').count(),4);
  assert.equal(await page.locator('.metrics > *').count(),3);
  for (const id of routes) {
    await page.locator('#home .tiles a[href="#'+id+'"]').click();
    await active(id);
    if (release && id === 'exflow') {
      assert.match(await page.locator('#exflow').innerText(),/paused/i);
      assert.equal(await page.locator('#exflow li').innerText(),'Check the invoice');
      assert.equal(await page.locator('[data-live],[data-run],[data-runstate]').count(),0);
    }
    if (release && id === 'receipt') {
      const steps = page.locator('#receipt.on ol.st');
      assert.equal(await steps.evaluate(el=>getComputedStyle(el).display),'block');
      assert.equal(await steps.evaluate(el=>getComputedStyle(el,'::after').content),'none');
    }
    if (release && id === 'rules') {
      assert.match(await page.locator('#rules.on').innerText(),/Confirm before saving/);
    }
    await page.locator('#'+id+'.view.on .back').click();
    await active('home');
  }
  if (width === 390) {
    for (const id of [...routes,'home']) {
      await page.locator('#sections a[href="#'+id+'"]').click();
      await active(id);
    }
  }
}

async function check() {
  const browser = await chromium.launch({executablePath:process.env.CHROME_BIN || undefined});
  try {
    for (const [width,height] of [[320,568],[390,844],[768,1024],[820,780],[1440,900]]) {
      const page = await browser.newPage({viewport:{width,height},reducedMotion:'reduce'});
      page.setDefaultTimeout(4000);
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      // Fulfill the two absolute app paths locally, including the sign-out redirect.
      await page.route('**/*',route=>{
        const url = new URL(route.request().url());
        if (url.protocol === 'file:') return route.continue();
        if (url.origin+'/' === localSite && ['/', '/handbook'].includes(url.pathname)) {
          const file = url.pathname === '/' ? 'index.html' : 'handbook.html';
          return route.fulfill({path:resolve(__dirname,'..','dist',file),contentType:'text/html'});
        }
        return route.abort();
      });
      const fits = async () => assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth),'Overflow at '+width);
      await page.goto(pageURL('preview','index.html'));
      await fits();
      await page.locator('#go').click();
      await checkHandbook(page,width,fits,false);
      await page.locator('#out').click();
      await page.locator('#go').waitFor();
      if (process.argv.includes('--release')) {
        await page.addInitScript(mockFirebase);
        await page.goto(localSite+'?signedOut');
        assert.equal((await page.locator('#go').innerText()).trim(),'Sign in with Google');
        await page.locator('#go').click();
        await checkCalls(page,[],[true]);
        await fits();
        await page.goto(localSite);
        assert.equal((await page.locator('#go').innerText()).trim(),'Open handbook');
        await checkCalls(page);
        await fits();
        await page.locator('#go').click();
        await checkHandbook(page,width,fits,true);
        await checkCalls(page,['handbook/main']);
        const out = page.getByRole('button',{name:'Sign out'});
        assert.ok(await out.isVisible() && await out.isEnabled());
        await out.click();
        await page.waitForURL(localSite);
        assert.equal((await page.locator('#go').innerText()).trim(),'Sign in with Google');
        await checkCalls(page);
        await fits();
      }
      assert.deepEqual(errors,[]);
      console.log(width+'px passed');
      await page.close();
    }
  } finally { await browser.close(); }
}
check().catch(error=>{console.error(error); process.exitCode=1;});
