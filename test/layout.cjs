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
      if (collection === 'foxtrotRepairs') return {
        orderBy() { return this; },limit() { return this; },
        async get(options) {
          calls.reads.push(collection+'/'+options.source);
          return {docs:[]};
        }
      };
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

async function checkClock(page,expected) {
  const mast = page.locator('.mast');
  const local = mast.locator('.local');
  const city = mast.locator('.local > span');
  const time = local.locator('time#clock');
  assert.equal(await page.locator('#clock').count(),1);
  assert.ok(await city.isVisible() && await time.isVisible(),'Auckland and its time must both be visible');
  assert.equal((await city.innerText()).trim(),'Auckland');
  assert.ok(await city.evaluate(el=>parseFloat(getComputedStyle(el).fontSize)>0),'Auckland label is hidden');
  assert.equal((await time.innerText()).trim().replace(/\s+/g,' '),expected);
  const [header,clock] = await Promise.all([mast.boundingBox(),local.boundingBox()]);
  const right = box => box.x+box.width;
  assert.ok(Math.abs(right(header)-right(clock))<2,'Clock must align to the right of the header');
  assert.ok(await page.locator('#sections a').evaluateAll(links=>links.every(el=>el.scrollWidth<=el.clientWidth+1)),'Clipped navigation label');
  const signOut = page.locator('#out');
  if (await signOut.count()) {
    const out = await signOut.boundingBox();
    assert.ok(out,'Sign-out button must remain visible');
    assert.ok(right(out)<=clock.x || right(clock)<=out.x ||
      out.y+out.height<=clock.y || clock.y+clock.height<=out.y,'Clock overlaps the sign-out button');
  }
}

async function checkInbox(panel,fits,release) {
  if (release) {
    // The offline release fixture has no Microsoft application configuration.
    assert.match(await panel.innerText(),/setup needed/i);
    return;
  }
  const show = panel.getByRole('button',{name:'Show sample'});
  const board = panel.locator('.mail-board');
  await show.click();
  await board.waitFor();
  assert.equal(await board.locator('.mail-column:visible').count(),4);
  const sample = await board.innerText();
  assert.ok(sample.trim(),'The sample board must contain visible text');
  await fits();
  const search = panel.locator('input[type="search"]:visible');
  await search.fill('zz-no-such-workshop-message-9248');
  const empty = panel.getByText(/\b(?:no (?:matching|matches|results|messages|mail|emails)|nothing (?:matches|found)|0 (?:results|matches|messages))\b/i);
  await empty.filter({visible:true}).first().waitFor();
  if (await board.isVisible()) assert.notEqual(await board.innerText(),sample,'Search did not filter sample mail');
  await fits();
  await search.fill('');
  await board.waitFor();
  assert.equal(await board.innerText(),sample);
  await panel.getByRole('button',{name:'Hide sample'}).click();
  await board.waitFor({state:'hidden'});
  await show.waitFor();
}

async function checkHandbook(page,width,fits,release) {
  const labels = {alpha:'Alpha',bravo:'Bravo',exflow:'Echo',foxtrot:'Foxtrot',receipt:'Romeo',stock:'Sierra',rules:'Whiskey'};
  const routes = Object.keys(labels);
  async function active(id) {
    await page.locator('#'+id+'.view.on').waitFor();
    assert.equal(await page.locator('.view.on').count(),1);
    assert.equal(await page.locator('#sections a[aria-current="page"]').getAttribute('href'),'#'+id);
    await fits();
  }
  await active('home');
  assert.equal(await page.locator('#home .tiles a').count(),7);
  assert.equal(await page.locator('#sections a').count(),8);
  assert.equal(await page.locator('.metrics > *').count(),3);
  for (const id of routes) {
    const link = page.locator('#sections a[href="#'+id+'"]');
    assert.equal((await link.textContent()).trim(),labels[id]);
    await page.locator('#home .tiles a[href="#'+id+'"]').click();
    await active(id);
    if (id === 'alpha' || id === 'bravo') {
      await checkInbox(page.locator('#'+id+'.view.on'),fits,release);
    }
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
    for (const [width,height] of [[320,568],[390,844],[641,900],[768,1024],[820,780],[1440,900]]) {
      const page = await browser.newPage({viewport:{width,height},reducedMotion:'reduce',timezoneId:'UTC'});
      // A UTC browser and fixed summer/winter instants catch device-time and fixed-offset clocks.
      const [instant,expected] = width === 390 || width === 820
        ? ['2026-07-10T11:42:00Z','11:42 PM']
        : ['2026-01-10T22:32:00Z','11:32 AM'];
      await page.clock.setFixedTime(new Date(instant));
      page.setDefaultTimeout(4000);
      const errors = [];
      const unexpectedRequests = [];
      page.on('pageerror', e => errors.push(e.message));
      // Fulfill the two absolute app paths locally, including the sign-out redirect.
      await page.route('**/*',route=>{
        const url = new URL(route.request().url());
        if (url.protocol === 'file:') return route.continue();
        if (url.origin+'/' === localSite && ['/', '/handbook'].includes(url.pathname)) {
          const file = url.pathname === '/' ? 'index.html' : 'handbook.html';
          return route.fulfill({path:resolve(__dirname,'..','dist',file),contentType:'text/html'});
        }
        // The Firebase SDK is mocked above. MSAL and Graph must never start automatically.
        if (url.origin !== 'https://www.gstatic.com' || !url.pathname.startsWith('/firebasejs/')) {
          unexpectedRequests.push(url.origin);
        }
        return route.abort();
      });
      const fits = async () => {
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth),'Overflow at '+width);
        await checkClock(page,expected);
      };
      await page.goto(pageURL('preview','index.html'));
      await fits();
      await page.locator('#go').click();
      await checkHandbook(page,width,fits,false);
      await page.locator('#out').click();
      await page.locator('#go').waitFor();
      await fits();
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
        await checkCalls(page,['handbook/main','foxtrotRepairs/server']);
        const out = page.getByRole('button',{name:'Sign out'});
        assert.ok(await out.isVisible() && await out.isEnabled());
        await out.click();
        await page.waitForURL(localSite);
        assert.equal((await page.locator('#go').innerText()).trim(),'Sign in with Google');
        await checkCalls(page);
        await fits();
      }
      assert.deepEqual(errors,[]);
      assert.deepEqual(unexpectedRequests,[],'Unexpected network request without Outlook setup');
      console.log(width+'px passed');
      await page.close();
    }
  } finally { await browser.close(); }
}
check().catch(error=>{console.error(error); process.exitCode=1;});
