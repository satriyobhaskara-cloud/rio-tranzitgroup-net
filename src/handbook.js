function handbookPage(app) {
  const auth = app.auth();
  const root = document.getElementById('app');
  const out = document.getElementById('out');
  let generation = 0;
  function status(text) {
    const p = document.createElement('p');
    p.setAttribute('role','status');
    p.textContent = text;
    root.replaceChildren(p);
  }
  function show() {
    const hash = location.hash.slice(1);
    const id = ['exflow','receipt','stock'].includes(hash) ? hash : 'home';
    root.querySelectorAll('.view').forEach(view => view.classList.toggle('on',view.id===id));
    window.scrollTo(0,0);
  }
  function render(html) {
    // Only project administrators can write this handbook. Prepare it off-screen
    // so the original action and counters never appear, even during first paint.
    const template = document.createElement('template');
    template.innerHTML = html;
    const content = template.content;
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
    show();
  }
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
  out.onclick = () => exit();
  window.addEventListener('hashchange',show);
  auth.onAuthStateChanged(async user => {
    if (leaving) return;
    const current = ++generation;
    status('Loading the handbook…');
    if (!user) {
      const section = ['#exflow','#receipt','#stock'].includes(location.hash) ? location.hash : '';
      return location.replace('/' + section);
    }
    if (!user.emailVerified) return exit(true);
    try {
      // Firestore rules check the verified Google identity. Never use a cached
      // handbook to decide whether the current session has access.
      const doc = await app.firestore().collection('handbook').doc('main').get({source:'server'});
      if (current !== generation) return;
      if (!doc.exists || typeof doc.data().html !== 'string') throw Error('Missing handbook');
      render(doc.data().html);
    } catch (error) {
      if (current !== generation) return;
      if (error.code === 'permission-denied') return exit(true);
      status('Could not load the handbook. Check your connection and reload this page.');
    }
  });
}
