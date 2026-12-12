// All browser requests are blocked or served from local files. No real records.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {resolve}=require('node:path');
const {pathToFileURL}=require('node:url');
const root=resolve(__dirname,'..');
const pagePath=file=>pathToFileURL(resolve(root,file)).href;

function fakeWorkshop(html) {
  const docs = window.testRepairs = {};
  const doc = id=>({id:id || 'synthetic',exists:!!docs[id],data:()=>docs[id]});
  const collection={
    doc,orderBy(){return this;},limit(){return this;},
    async get(options) {
      if(options.source!=='server') throw Error('Unexpected offline read');
      return {docs:Object.keys(docs).map(doc)};
    }
  };
  const db={
    collection(name){
      if(name==='handbook')return {doc:()=>({get:async()=>({exists:true,data:()=>({html})})})};
      if(name!=='foxtrotRepairs') throw Error('Unexpected collection');
      return collection;
    },
    async runTransaction(callback) {
      if (window.failSave) throw Error('Connection unavailable');
      return callback({get:async ref=>doc(ref.id),set:(ref,value)=>{docs[ref.id]=value;}});
    }
  };
  window.firebase={
    firestore:{FieldValue:{serverTimestamp:()=>1234}},
    initializeApp(){return {auth:()=>({onAuthStateChanged(fn){window.notify=fn;fn({emailVerified:true});}}),firestore:()=>db};}
  };
}
async function test() {
  const browser=await chromium.launch({executablePath:process.env.CHROME_BIN || undefined});
  try {
    for (const width of [390,1440]) {
      const page=await browser.newPage({viewport:{width,height:850},reducedMotion:'reduce'});
      const errors=[];
      page.on('pageerror',e=>errors.push(e.message));
      page.setDefaultTimeout(4000);
      await page.route('**/*',route=>route.request().url().startsWith('file:')?route.continue():route.abort());
      const panel=page.locator('#foxtrot');
      const q=s=>panel.locator(s);
      const field=key=>q('[name="'+key+'"]');
      const click=cls=>q('.fx-'+cls).click();
      const text=()=>q('.fx-feedback').innerText();
      const fits=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      await page.addInitScript(()=>{window.print=()=>{window.printInvoked=true;};});
      await page.goto(pagePath('preview/handbook.html')+'#foxtrot');
      await click('new');
      assert.ok(await q('.fx-save').isHidden());
      await field('fleet').fill('DEMO 24');
      await field('incident').fill('2026-12-10');
      await field('damage').fill('Rear left panel dent. <img src=x onerror=alert(1)>');
      await click('next');
      await field('quoteType').selectOption('Panel Quote');
      await field('repairer').fill('Example Panelworks');
      await field('estimate').fill('-100');
      await click('download');
      assert.ok(await field('estimate').evaluate(input=>!input.validity.valid));
      await field('estimate').fill('1250.50');
      await click('next');
      await field('progress').selectOption('In workshop');
      await field('log').fill('Panel removed for repair.');
      await click('next');
      await field('claim').fill('TEST-004');
      await field('cost').fill('1200.00');
      await field('outcome').fill('Inspection pending.');
      await fits();
      await click('print');
      assert.ok(await page.evaluate(()=>window.printInvoked));
      await page.emulateMedia({media:'print'});
      assert.ok(await q('.fx-report').isVisible() && await page.locator('.top').isHidden());
      assert.match(await q('.fx-report').innerText(),/1,250.50/);
      assert.equal(await panel.locator('img').count(),0);
      await page.emulateMedia({media:'screen'});
      const downloaded=page.waitForEvent('download');
      await click('download');
      const file=await downloaded;
      const json=readFileSync(await file.path());
      const record=JSON.parse(json);
      assert.equal(record.stage,3);
      assert.equal(record.quoteType,'Panel Quote');
      assert.equal(record.claim,'TEST-004');
      assert.ok(!('id' in record) && !('revision' in record));
      await page.addInitScript(fakeWorkshop,readFileSync(resolve(root,'src/preview.html'),'utf8'));
      await page.goto(pagePath('dist/handbook.html')+'#foxtrot');
      await panel.locator('.fx-lane').first().waitFor();
      const open=data=>q('input[type=file]').setInputFiles({name:'test.json',mimeType:'application/json',buffer:data});
      await open(Buffer.from(JSON.stringify({...record,stage:9})));
      await q('.fx-message').filter({hasText:'valid Foxtrot'}).waitFor();
      assert.ok(await q('.fx-editor').isHidden());
      await open(json);
      await q('.fx-report').waitFor();
      assert.equal(await field('claim').inputValue(),'TEST-004');
      assert.equal(await page.evaluate(()=>Object.keys(window.testRepairs).length),0);
      await click('save');
      assert.match(await text(),/Saved to cloud/);
      assert.equal(await page.evaluate(()=>window.testRepairs.synthetic.revision),1);
      await click('close');
      await click('refresh');
      await q('[type=search]').fill('TEST-004');
      await click('item');
      await q('.fx-steps button').nth(2).click();
      await field('progress').selectOption('Completed');
      await click('save');
      assert.equal(await page.evaluate(()=>window.testRepairs.synthetic.progress),'Completed');
      await field('log').fill('Pending update');
      await page.evaluate(()=>{window.failSave=true;});
      await click('save');
      assert.match(await text(),/save failed/);
      assert.equal(await field('log').inputValue(),'Pending update');
      await page.evaluate(()=>{window.failSave=false;window.testRepairs.synthetic.revision++;});
      await click('save');
      assert.match(await text(),/newer version/);
      assert.notEqual(await page.evaluate(()=>window.testRepairs.synthetic.log),'Pending update');
      await fits();
      await page.evaluate(()=>window.notify({emailVerified:true}));
      await q('.fx-new').waitFor();
      assert.equal(await field('log').inputValue(),'');
      assert.deepEqual(errors,[]);
      await page.close();
      console.log(width+'px repair round-trip, print layout, new record, edits, conflict and cleanup passed');
    }
  } finally {await browser.close();}
}
test().catch(e=>{console.error(e);process.exitCode=1;});
