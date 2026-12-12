// Optional browser regression checks. All remote requests are blocked.
const {chromium} = require('playwright');
const assert = require('node:assert/strict');
const {pathToFileURL} = require('node:url');
const {resolve} = require('node:path');
const pageURL = (folder,file) => pathToFileURL(resolve(__dirname,'..',folder,file)).href;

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
        // Fake the Firebase interface before loading the local HTML; never read real records.
        await page.addInitScript(()=>{
          const localAuth = {onAuthStateChanged(cb){ cb({email:ADMINS[0]}); }};
          window.firebase = {
            initializeApp(){}, auth:()=>localAuth,
            firestore:()=>({collection:()=>({doc:key=>({get:async()=>({
              exists:key!=='run',data:()=>({
                html:'<div class="view" id="home"><a href="#exflow">Review</a></div>' +
                  '<div class="view" id="exflow"><style>.st{display:grid;grid-template-columns:44px 1fr}.st:not(:last-child):after{content:""}</style>' +
                  '<span data-live="n"></span><button data-run>Test</button><a href="#receipt">Receipt</a></div>' +
                  '<div class="view" id="receipt"><ol class="st"><li>First</li><li>Second</li></ol><p>Note</p></div>',
                json:'{"n":42}'
              })
            })})})})
          };
        });
        await page.goto(pageURL('dist','index.html'));
        assert.equal((await page.locator('#go').innerText()).trim(),'Open handbook');
        await fits();
        await page.goto(pageURL('dist','handbook.html'));
        await page.locator('#home.on a').click();
        await page.locator('#exflow.on').waitFor();
        assert.equal(await page.locator('[data-live]').innerText(),'42');
        await fits();
        await page.locator('a[href="#receipt"]').click();
        const steps = page.locator('#receipt.on ol.st');
        assert.equal(await steps.evaluate(el=>getComputedStyle(el).display),'block');
        assert.equal(await steps.evaluate(el=>getComputedStyle(el,'::after').content),'none');
        await fits();
      }
      assert.deepEqual(errors,[]);
      console.log(width+'px passed');
      await page.close();
    }
  } finally { await browser.close(); }
}
check().catch(error=>{console.error(error); process.exitCode=1;});
