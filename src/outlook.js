// One instance per authorised handbook session. Only connect() may open a popup.
function outlookClient(config, msal) {
  const sessions = Object.create(null);
  const guid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
  const digest = /^[0-9a-f]{64}$/;
  const scopes = id => [id === 'alpha' ? 'Mail.Read.Shared' : 'Mail.Read'];
  const reconnect = 'Connect this inbox again with your workshop Microsoft account.';
  const cancelled = 'The inbox request was cancelled.';
  let app, initializing;
  let disposed = false, ready = false, connecting = false;

  class InboxError extends Error {
    constructor(message) {
      super(message);
      this.userMessage = message;
    }
  }
  function safeError(error, fallback) {
    if (error instanceof InboxError) return error;
    switch (error?.errorCode) {
      case 'user_cancelled': return new InboxError('Microsoft sign-in was cancelled.');
      case 'empty_window_error':
      case 'popup_window_error': return new InboxError('Allow pop-ups for this site and try connecting again.');
      case 'consent_required': return new InboxError('Microsoft requires consent. Ask your IT team to check read access.');
      case 'interaction_required':
      case 'login_required': return new InboxError(reconnect);
      default: return new InboxError(fallback);
    }
  }
  async function clear(account) {
    // Clear this app's cache locally without signing out of Microsoft in other tabs.
    try { await app?.clearCache(account ? {account} : undefined); } catch {}
  }
  async function initialize() {
    try {
      if (!guid.test(config?.tenantId) || !guid.test(config.clientId) ||
          !digest.test(config.alphaHash) || !digest.test(config.bravoHash)) {
        throw new InboxError('Outlook setup is incomplete. Ask the workshop administrator to check the connection.');
      }
      app = new msal.PublicClientApplication({
        auth: {
          clientId:config.clientId,
          authority:'https://login.microsoftonline.com/'+config.tenantId,
          redirectUri:location.origin+'/outlook-callback'
        },
        cache:{cacheLocation:'memoryStorage'},
        system:{loggerOptions:{piiLoggingEnabled:false, loggerCallback() {}}}
      });
      await app.initialize();
      if (disposed) throw new InboxError(cancelled);
      ready = true;
    } catch (error) {
      throw safeError(error,'Could not start Microsoft sign-in. Reload the page and try again.');
    } finally {
      if (disposed) await clear();
    }
  }
  async function init() {
    if (disposed) throw new InboxError(cancelled);
    return initializing ??= initialize();
  }
  function check(id) {
    if (disposed) throw new InboxError(cancelled);
    if (!ready || (id !== 'alpha' && id !== 'bravo')) throw new InboxError(reconnect);
  }
  async function matches(input, expected) {
    if (typeof input !== 'string' || !input.trim()) return false;
    const bytes = new TextEncoder().encode(input.trim().toLowerCase());
    const hash = await crypto.subtle.digest('SHA-256',bytes);
    return Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('') === expected;
  }
  async function verify(account, expectedId) {
    if (!account?.homeAccountId || (expectedId && account.homeAccountId !== expectedId) ||
        account.tenantId?.toLowerCase() !== config.tenantId.toLowerCase() ||
        !await matches(account.username,config.bravoHash)) {
      if (account) await clear(account);
      throw new InboxError('Choose the designated workshop Microsoft account in the correct organisation.');
    }
  }
  async function connect(id, address) {
    check(id);
    if (connecting) throw new InboxError('Finish the open Microsoft sign-in first.');
    connecting = true;
    sessions[id]?.request?.abort();
    delete sessions[id];
    try {
      let mailbox = 'me';
      if (id === 'alpha') {
        if (!await matches(address,config.alphaHash)) throw new InboxError('Enter the workshop shared inbox address.');
        mailbox = 'users/'+encodeURIComponent(address.trim().toLowerCase());
      }
      check(id);
      const {account} = await app.loginPopup({scopes:scopes(id),prompt:'select_account'});
      check(id);
      await verify(account);
      check(id);
      sessions[id] = {mailbox,homeAccountId:account.homeAccountId};
    } catch (error) {
      throw safeError(error,'Microsoft sign-in failed. Check your work account and read permissions.');
    } finally {
      connecting = false;
      if (disposed) await clear();
    }
  }

  async function get(url, token, signal) {
    const response = await fetch(url,{
      method:'GET', credentials:'omit', redirect:'error', referrerPolicy:'no-referrer',
      cache:'no-store', signal, headers:{Authorization:'Bearer '+token, Accept:'application/json'}
    });
    if (response.status === 401) throw new InboxError(reconnect);
    if (response.status === 403) throw new InboxError('Microsoft denied read access. Ask your IT team to check mailbox permissions.');
    if (response.status === 404) throw new InboxError('Microsoft could not find this inbox. Check the mailbox with your IT team.');
    if (response.status === 429) throw new InboxError('Microsoft is limiting requests. Wait a few minutes and try again.');
    if (!response.ok) throw new InboxError('Outlook could not load this inbox. Try again later.');
    return response.json();
  }
  function outlookLink(value) {
    try {
      const url = new URL(value);
      if (url.protocol === 'https:' && !url.username && !url.password &&
          ['outlook.office365.com','outlook.office.com','outlook.cloud.microsoft'].includes(url.host) &&
          /^\/(owa|mail)(\/|$)/i.test(url.pathname)) return url.href;
    } catch {}
    return '';
  }
  // Do not retain the Graph envelope, other properties, or any continuation links.
  function message({subject,bodyPreview,importance,from,isRead,flag,receivedDateTime,hasAttachments,webLink}) {
    return {subject,bodyPreview,importance,from,isRead,flag,receivedDateTime,hasAttachments,webLink:outlookLink(webLink)};
  }
  async function load(id, signal) {
    check(id);
    const session = sessions[id];
    if (!session) throw new InboxError(reconnect);
    if (signal?.aborted) throw new InboxError(cancelled);
    session.request?.abort();
    const request = new AbortController();
    session.request = request;
    const abort = () => request.abort();
    signal?.addEventListener('abort',abort,{once:true});
    const guard = () => {
      if (disposed || request.signal.aborted || sessions[id] !== session) throw new InboxError(cancelled);
    };
    let fallback = reconnect;
    try {
      const account = app.getAccount({homeAccountId:session.homeAccountId,tenantId:config.tenantId});
      await verify(account,session.homeAccountId);
      guard();
      const result = await app.acquireTokenSilent({account,scopes:scopes(id)});
      guard();
      await verify(result.account,session.homeAccountId);
      if (!result.accessToken) throw new InboxError(reconnect);
      guard();
      fallback = 'Could not load the inbox. Check your connection and try again.';
      const inbox = 'https://graph.microsoft.com/v1.0/'+session.mailbox+'/mailFolders/inbox';
      const fields = 'subject,bodyPreview,importance,from,isRead,flag,receivedDateTime,hasAttachments,webLink';
      const [folder,page] = await Promise.all([
        get(inbox+'?$select=totalItemCount,unreadItemCount',result.accessToken,request.signal),
        get(inbox+'/messages?$top=50&$orderby=receivedDateTime%20desc&$select='+fields,result.accessToken,request.signal)
      ]);
      guard();
      const {totalItemCount:total,unreadItemCount:unread} = folder;
      if (![total,unread].every(n=>Number.isSafeInteger(n) && n>=0) || !Array.isArray(page.value))
        throw new InboxError('Outlook returned incomplete inbox data. Please refresh.');
      return {messages:page.value.slice(0,50).map(message),total,unread};
    } catch (error) {
      guard();
      abort();
      throw safeError(error,fallback);
    } finally {
      signal?.removeEventListener('abort',abort);
      if (session.request === request) delete session.request;
      if (disposed) await clear();
    }
  }
  async function dispose() {
    disposed = true;
    for (const id of Object.keys(sessions)) {
      sessions[id].request?.abort();
      delete sessions[id];
    }
    await clear();
  }
  return {init,connect,load,dispose};
}
