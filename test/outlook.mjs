// All identities, tokens, MSAL calls and Graph responses are synthetic.
import assert from 'node:assert/strict';
import {createHash,webcrypto} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const source = readFileSync(new URL('../src/outlook.js',import.meta.url),'utf8');
const origin = 'https://workshop.example.test';
const hash = text=>createHash('sha256').update(text).digest('hex');
const config = {
  clientId:'11111111-2222-3333-4444-555555555555',
  tenantId:'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',
  alphaHash:hash('shared+test@example.test'), bravoHash:hash('operator@example.test')
};
const account = {
  username:'Operator@EXAMPLE.test', homeAccountId:'synthetic-id',
  tenantId:config.tenantId.toUpperCase()
};
const shared = ' Shared+Test@Example.Test ';
const folder = {totalItemCount:96,unreadItemCount:21};
const item = {
  subject:'<b>plain text</b>',bodyPreview:'Synthetic preview',isRead:false,
  from:{emailAddress:{name:'Example'}},flag:{flagStatus:'flagged'},importance:'high',
  hasAttachments:true,receivedDateTime:'2026-01-01T00:00:00Z',
  webLink:'https://outlook.office365.com/owa/?ItemID=example'
};
const page = {
  '@odata.nextLink':'https://other.example.test/ignore',
  value:[{...item,body:'excluded'},...[
    'http://outlook.office.com/owa/','https://outlook.office.com.evil.test/mail/',
    'javascript:alert(1)','https://name@outlook.office.com/mail/','https://outlook.office.com/redirect'
  ].map(webLink=>({...item,webLink})),...Array(50).fill(item)]
};
const syntheticResponse = url => ({
  ok:true, status:200,
  json:async()=>url.pathname.endsWith('/messages') ? page : folder
});
function fixture(settings=config) {
  const calls = {init:0,popup:[],silent:[],clear:[],fetch:[],accounts:[]};
  const fake = {
    popup:()=>({account}), cached:()=>account, token:()=>({account,accessToken:'synthetic-token'}),
    fetch:syntheticResponse
  };
  class PublicClientApplication {
    constructor(options) { calls.options = options; }
    async initialize() { calls.init++; }
    async loginPopup(request) { calls.popup.push(request); return fake.popup(); }
    getAccount(filter) { calls.accounts.push(filter); return fake.cached(); }
    async acquireTokenSilent(request) { calls.silent.push(request); return fake.token(); }
    async clearCache(request) { calls.clear.push(request); }
  }
  const create = runInNewContext(source+'\noutlookClient',{
    crypto:webcrypto,TextEncoder,AbortController,URL,location:{origin},
    fetch:async(raw,options)=>{
      const url = new URL(raw);
      calls.fetch.push({url,options});
      return fake.fetch(url,options);
    }
  });
  return {client:create(settings,{PublicClientApplication}),calls,fake};
}
async function rejects(promise,match) {
  await assert.rejects(promise,err=>{
    assert.match(err.userMessage,match);
    assert.equal(err.message,err.userMessage);
    assert.doesNotMatch(err.stack+' '+JSON.stringify(err),/sensitive|synthetic-token|example\.test/i);
    return true;
  });
}
function deferred() {
  let resolve;
  const promise = new Promise(done=>{resolve=done;});
  return {promise,resolve};
}

{
  const {client,calls} = fixture({...config,tenantId:'common'});
  await rejects(client.init(),/setup/);
  assert.equal(calls.init,0);
}
{
  const {client,calls} = fixture();
  await rejects(client.connect('bravo'),/Connect/);
  await Promise.all([client.init(),client.init()]);
  assert.equal(calls.init,1);
  assert.equal(calls.options.auth.authority,'https://login.microsoftonline.com/'+config.tenantId);
  assert.equal(calls.options.auth.redirectUri,origin+'/outlook-callback');
  assert.equal(calls.options.cache.cacheLocation,'memoryStorage');
  await rejects(client.connect('__proto__'),/Connect/);
  await rejects(client.connect('alpha','wrong@example.test'),/shared inbox/);
  await rejects(client.load('bravo'),/Connect/);
  assert.equal(calls.popup.length+calls.fetch.length+calls.silent.length,0);
  const bravo = client.connect('bravo','ignored@example.test');
  assert.equal(calls.popup.length,1);
  await bravo;
  await rejects(client.load('alpha'),/Connect/);
  await client.connect('alpha',shared);
  assert.equal(calls.fetch.length,0);
  assert.deepEqual(calls.popup.map(r=>[...r.scopes,r.prompt]),[
    ['Mail.Read','select_account'],['Mail.Read.Shared','select_account']
  ]);
  for (const id of ['alpha','bravo','alpha']) {
    const result = await client.load(id);
    assert.equal(result.total,96);
    assert.equal(result.unread,21);
    assert.equal(result.messages.length,50);
    assert.deepEqual(JSON.parse(JSON.stringify(result.messages[0])),item);
    assert.ok(result.messages.slice(1,6).every(m=>m.webLink===''));
    assert.equal(calls.accounts.at(-1).homeAccountId,account.homeAccountId);
    assert.equal(calls.silent.at(-1).account,account);
    assert.deepEqual([...calls.silent.at(-1).scopes],id==='alpha'?['Mail.Read.Shared']:['Mail.Read']);
    const path = '/v1.0/'+(id==='alpha'?'users/shared%2Btest%40example.test':'me')+'/mailFolders/inbox';
    const [metadata,messages] = calls.fetch.slice(-2);
    assert.equal(metadata.url.pathname,path);
    assert.equal(metadata.url.searchParams.get('$select'),'totalItemCount,unreadItemCount');
    assert.equal(messages.url.pathname,path+'/messages');
    assert.equal(messages.url.searchParams.get('$top'),'50');
    assert.equal(messages.url.searchParams.get('$orderby'),'receivedDateTime desc');
    assert.deepEqual(messages.url.searchParams.get('$select').split(',').sort(),Object.keys(item).sort());
    for (const {url,options} of [metadata,messages]) {
      assert.equal(url.origin,'https://graph.microsoft.com');
      assert.equal(options.method,'GET');
      assert.equal(options.headers.Authorization,'Bearer synthetic-token');
      assert.equal(options.credentials,'omit');
      assert.equal(options.redirect,'error');
      assert.equal(options.cache,'no-store');
      assert.equal(options.referrerPolicy,'no-referrer');
      assert.ok(!options.body && !url.href.includes('synthetic-token'));
    }
  }
  assert.equal(calls.fetch.length,6);
  assert.equal(calls.popup.length,2);
  await client.dispose();
  assert.equal(calls.clear.length,1);
  await rejects(client.load('alpha'),/cancelled/);
}
{
  const {client,fake,calls} = fixture();
  await client.init();
  for (const changed of [{username:'other@example.test'},{tenantId:config.clientId}]) {
    fake.popup = ()=>({account:{...account,...changed}});
    await rejects(client.connect('alpha',shared),/designated/);
    await rejects(client.load('alpha'),/Connect/);
  }
  assert.equal(calls.clear.length,2);
  fake.popup = ()=>{ throw {errorCode:'user_cancelled',message:'sensitive',userMessage:'sensitive'}; };
  await rejects(client.connect('bravo'),/cancelled/);
  fake.popup = ()=>({account});
  await client.connect('bravo');
  fake.cached = ()=>null;
  await rejects(client.load('bravo'),/designated/);
  assert.equal(calls.silent.length,0);
  fake.cached = ()=>account;
  fake.token = ()=>({account:{...account,username:'other@example.test'},accessToken:'synthetic-token'});
  await rejects(client.load('bravo'),/designated/);
  fake.token = ()=>{ throw new Error('sensitive'); };
  await rejects(client.load('bravo'),/Connect/);
  assert.equal(calls.fetch.length,0);
  assert.equal(calls.popup.length,4);
}
{
  const {client,fake} = fixture();
  await client.init();
  await client.connect('bravo');
  let bodyReads = 0;
  for (const [status,reason] of [[401,/Connect/],[403,/denied/],[404,/find/],[429,/limiting/],[503,/later/]]) {
    fake.fetch = ()=>({ok:false,status,json(){bodyReads++;return {error:'sensitive'};}});
    await rejects(client.load('bravo'),reason);
  }
  assert.equal(bodyReads,0);
  fake.fetch = ()=>{ throw new Error('sensitive'); };
  await rejects(client.load('bravo'),/connection/);
  fake.fetch = ()=>({ok:true,json:async()=>({})});
  await rejects(client.load('bravo'),/incomplete/);
}
{
  const {client,calls,fake} = fixture();
  await client.init();
  const held = deferred();
  fake.popup = ()=>held.promise;
  const signIn = client.connect('bravo');
  await rejects(client.connect('alpha',shared),/open Microsoft/);
  await client.dispose();
  held.resolve({account});
  await rejects(signIn,/cancelled/);
  assert.equal(calls.clear.length,2);
  assert.equal(calls.fetch.length,0);
}
{
  const {client,calls,fake} = fixture();
  await client.init();
  await client.connect('alpha',shared);
  await client.connect('bravo');
  const controller = new AbortController();
  controller.abort();
  await rejects(client.load('bravo',controller.signal),/cancelled/);
  assert.equal(calls.silent.length,0);
  const started = deferred(), held = deferred();
  fake.fetch = async url=>{
    if (url.pathname.includes('/users/')) {
      started.resolve();
      await held.promise;
    }
    return syntheticResponse(url);
  };
  const active = new AbortController();
  const alpha = client.load('alpha',active.signal);
  await started.promise;
  active.abort();
  assert.ok(calls.fetch.every(r=>r.options.signal.aborted));
  const bravo = await client.load('bravo');
  assert.equal(bravo.messages.length,50);
  held.resolve();
  await rejects(alpha,/cancelled/);
  const acquiring = deferred(), token = deferred();
  fake.token = ()=>{acquiring.resolve();return token.promise;};
  const stale = client.load('bravo');
  await acquiring.promise;
  await client.dispose();
  token.resolve({account,accessToken:'synthetic-token'});
  await rejects(stale,/cancelled/);
  assert.equal(calls.fetch.length,4);
}
console.log('Offline Outlook checks passed for delegated inboxes, account selection, GET requests, errors and cancellation.');
