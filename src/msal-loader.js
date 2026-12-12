let libraryLoad;
function loadMicrosoftLibrary() {
  return libraryLoad ??= new Promise((resolve,reject)=>{
    const script=document.createElement('script');
    script.onload=resolve;
    script.onerror=()=>reject(new Error('Could not load Microsoft sign-in'));
    script.src='/outlook-msal.js';
    document.head.append(script);
  });
}
function workshopMailboxURL(id,address) {
  return 'https://outlook.cloud.microsoft/mail/'+(id==='alpha'?encodeURIComponent(address)+'/':'');
}
