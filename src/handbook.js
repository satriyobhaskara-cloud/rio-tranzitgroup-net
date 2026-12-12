function handbookPage(app) {
  const auth = app.auth();
  const root = document.getElementById('app');
  const out = document.getElementById('out');
  let generation = 0;
  let show;
  window.addEventListener('hashchange',()=>show?.());
  function status(text) {
    const p = document.createElement('p');
    p.setAttribute('role','status');
    p.textContent = text;
    show?.dispose();
    show = undefined;
    document.getElementById('sections').hidden = true;
    root.replaceChildren(p);
  }
  function render(html,settings) {
    // Only project administrators can write this handbook. Prepare it off-screen
    // so the original action and counters never appear, even during first paint.
    const template = document.createElement('template');
    template.innerHTML = html;
    const content = template.content;
    // Allow the guide's static markup and radio tabs. Reject executable tags,
    // external loads and collisions with the shell before attaching anything.
    const tags = new Set('div h1 p section a span svg path h2 rect circle h3 b style i button input label em h4 kbd ol li ul br pre aside strong'.split(' '));
    const attrs = new Set('class id href width height viewbox fill stroke stroke-width stroke-linecap d stroke-linejoin x y rx cx cy r style data-live data-run data-runstate type role name for checked'.split(' '));
    for (const node of content.querySelectorAll('*')) {
      if (!tags.has(node.localName)) throw Error('Unsupported guide element');
      for (const attr of node.attributes) {
        if (!attrs.has(attr.name.toLowerCase())) throw Error('Unsupported guide attribute');
        if (attr.name==='href' && !/^#(home|exflow|receipt|stock)$/.test(attr.value)) throw Error('Unexpected guide link');
        if (attr.name==='id' && !/^(home|exflow|receipt|stock|t-[chs])$/.test(attr.value)) throw Error('Unexpected guide id');
      }
      const styles=node.localName==='style'?node.textContent:node.getAttribute('style') || '';
      if (/url\s*\(|@import|image-set|\\/i.test(styles)) throw Error('Unexpected external style');
    }
    if (!content.querySelector('#home') || !content.querySelector('#exflow')) throw Error('Missing sections');
    const exflow = content.querySelector('#exflow');
    const notice = document.createElement('section');
    notice.className = 'pause-notice';
    notice.innerHTML = '<div><h2>ExFlow checklists</h2><p>Live counts and run requests are paused until ExFlow is connected.</p></div><strong>Paused</strong>';
    const panel = exflow.querySelector('.xh');
    if (panel) panel.replaceWith(notice);
    else (exflow.querySelector('.xf') || exflow).prepend(notice);
    content.querySelectorAll('[data-live],[data-run],[data-runstate]').forEach(el=>el.remove());
    root.replaceChildren(content);
    show = prepareHandbook(root,settings,repairStore(app.firestore()));
  }
  window.addEventListener('pagehide',()=>{ ++generation; status('Session closed.'); });
  window.addEventListener('pageshow',event=>{ if(event.persisted) location.reload(); });
  let leaving = false;
  async function exit(denied = false) {
    if (leaving) return;
    leaving = true;
    ++generation;
    out.disabled = true;
    status('Signing out…');
    try {
      await auth.signOut();
      location.replace(denied ? '/?access=denied' : '/');
    } catch {
      status('Could not sign out. Please try again.');
      leaving = false;
      out.disabled = false;
    }
  }
  out.onclick = () => { if (!show || show.canLeave()) exit(); };
  auth.onAuthStateChanged(async user => {
    if (leaving) return;
    const current = ++generation;
    status('Loading the handbook…');
    if (!user) {
      const section = ['#exflow','#receipt','#stock','#rules','#alpha','#bravo','#foxtrot'].includes(location.hash) ? location.hash : '';
      return location.replace('/' + section);
    }
    if (!user.emailVerified) return exit(true);
    try {
      // Firestore rules check the verified Google identity. Never use a cached
      // handbook to decide whether the current session has access.
      const doc = await app.firestore().collection('handbook').doc('main').get({source:'server'});
      if (current !== generation) return;
      if (!doc.exists || typeof doc.data().html !== 'string') throw Error('Missing handbook');
      render(doc.data().html,doc.data().outlook);
    } catch (error) {
      if (current !== generation) return;
      if (error.code === 'permission-denied') return exit(true);
      status('Could not load the handbook. Check your connection and reload this page.');
    }
  });
}
