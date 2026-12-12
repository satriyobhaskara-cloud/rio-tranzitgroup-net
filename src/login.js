function signInPage(app) {
  const auth = app.auth();
  const go = document.getElementById('go');
  const message = document.getElementById('msg');
  const label = go.querySelector('span');
  const icon = go.querySelector('svg');
  const params = new URLSearchParams(location.search);
  if (params.get('access') === 'denied') {
    message.textContent = 'This account cannot open the handbook. Choose a workshop account.';
    history.replaceState(null, '', '/');
  }
  let busy = false;
  function render() {
    const signedIn = !!auth.currentUser;
    go.disabled = busy;
    icon.style.display = signedIn ? 'none' : '';
    label.textContent = busy ? 'Signing in…' : signedIn ? 'Open handbook' : 'Sign in with Google';
  }
  auth.onAuthStateChanged(render);
  go.addEventListener('click', async () => {
    if (busy) return;
    message.textContent = '';
    busy = true;
    render();
    try {
      if (!auth.currentUser) {
        const provider = new firebase.auth.GoogleAuthProvider();
        provider.setCustomParameters({prompt:'select_account'});
        await auth.signInWithPopup(provider);
      }
      const section = ['#exflow','#receipt','#stock','#rules','#alpha','#bravo','#foxtrot'].includes(location.hash) ? location.hash : '';
      location.assign('/handbook' + section);
    } catch (error) {
      busy = false;
      render();
      const messages = {
        'auth/popup-blocked':'Allow pop-ups for this site, then try again.',
        'auth/popup-closed-by-user':'Sign-in cancelled. You can try again.',
        'auth/network-request-failed':'Check your connection and try again.'
      };
      message.textContent = messages[error.code] || 'Could not sign in. Please try again.';
    }
  });
}
