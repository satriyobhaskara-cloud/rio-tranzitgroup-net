// Mail and manual reviews live only in this page. No message goes into HTML or storage.
const priorities = ['Now','Today','Review','FYI'];
const mailTime = new Intl.DateTimeFormat('en-NZ',{timeZone:'Pacific/Auckland',hour:'numeric',minute:'2-digit'});
function exampleMail(id) {
  const samples = id==='alpha' ? [
    ['Fleet 24 · bus out of service','Workshop control'],
    ['PO request for filters','Parts supplier'],
    ['Delivery schedule for next week','Warehouse'],
    ['FYI · holiday hours','Service desk']
  ] : [
    ['Urgent schedule change','Dispatch'],
    ['Booking confirmation needed today','Coordinator'],
    ['Invoice query for review','Accounts'],
    ['FYI · new office hours','Office team']
  ];
  return samples.map(([subject,name],i)=>({subject,from:{emailAddress:{name}},isRead:i>1,receivedDateTime:new Date()}));
}
function mailNode(tag,text,css) {
  const node = document.createElement(tag);
  if (css) node.className=css;
  node.textContent=text;
  return node;
}
function mailDashboard(view,id,settings) {
  const box = document.createElement('section');
  box.className = 'mail';
  box.innerHTML = '<div class="mail-tools"><a class="mail-open" target="_blank" rel="noopener noreferrer" hidden>Open Outlook ↗</a>'+
    '<button class="connect" hidden>Connect Microsoft</button><button class="refresh" hidden>Refresh</button>'+
    '<button class="paste">Review pasted mail</button><button class="sample">Show sample</button>'+
    '<button class="clear-mail" hidden>Clear</button></div>'+
    '<div class="mail-status" role="status"></div>'+
    '<form hidden><label>Paste one subject or short preview per line, up to 50 messages.'+
    '<textarea rows="4" autocomplete="off" spellcheck="false" maxlength="30000" required></textarea></label>'+
    '<p>Only paste text you can use here. Leave out sensitive details. Text is analysed in this tab and cleared when you sign out.</p>'+
    '<button class="primary">Review priorities</button> <button type="button" class="cancel">Cancel</button></form>'+
    '<div class="mail-filter" hidden><input type="search" autocomplete="off" aria-label="Search messages" placeholder="Search subject or sender">'+
    '<select aria-label="Category"><option value="">All categories</option></select><label><input type="checkbox"> Unread only</label></div>'+
    '<div class="mail-info"><strong>Suggested priorities</strong><span></span></div><div class="mail-board"></div>'+
    '<p class="method">Suggestions use keywords, Outlook flags and deadlines. Check the full message before acting. No emails are sent or changed.</p>';
  view.append(box);
  const el = selector=>box.querySelector(selector);
  const board=el('.mail-board'), stats=view.querySelector('.mail-stats'), search=el('[type=search]');
  const filter=el('select'), unread=el('[type=checkbox]'), form=el('form'), text=el('textarea');
  const status=el('.mail-status'), open=el('.mail-open'), connect=el('.connect');
  const address=settings?.[id];
  const valid=typeof address==='string' && /^[a-z\d._+-]+@[a-z\d.-]+\.[a-z]+$/i.test(address);
  const configured=!!(settings?.clientId && valid);
  if (valid) {
    open.href=workshopMailboxURL(id,address);
    open.hidden=false;
    view.querySelector('.portal-head p').textContent=address;
  }
  let mode='empty', rows=[], total, unseen, stamp, note='', active=false;
  let client, ready, busy=false, disposed=false, timer, request, generation=0;
  function drawBoard() {
    const term=search.value.toLowerCase().trim();
    const matching=rows.filter(row=>(!term || (row.subject+' '+row.sender).toLowerCase().includes(term)) &&
      (!filter.value || row.category===filter.value) && (!unread.checked || row.isRead===false));
    el('.mail-info span').textContent=mode==='empty'?'Review pasted messages or try a sample to see the board.':
      matching.length ? matching.length+' of '+rows.length+' reviewed' : 'No matching messages';
    board.replaceChildren();
    const prompts=['Safety, breakdowns and urgent requests','Due today or flagged for follow-up','Invoices, deliveries and other requests','Updates and information'];
    priorities.forEach((level,i)=>{
      const lane=mailNode('section','','mail-column');
      const subset=matching.filter(row=>row.priority===level);
      const heading=mailNode('h3',level);
      heading.append(mailNode('span',mode==='empty'?'–':subset.length));
      lane.append(heading);
      if (!subset.length) lane.append(mailNode('p',mode==='empty'?prompts[i]:'Nothing here','empty-lane'));
      for (const row of subset) {
        const card=mailNode('article','','mail-item');
        card.append(mailNode('span',row.category,'category'),mailNode('h4',row.subject));
        const sender=[row.isRead===false?'Unread':'',row.sender].filter(Boolean).join(' · ');
        if (sender) card.append(mailNode('div',sender,'mail-from'));
        card.append(mailNode('p',row.reason),mailNode('strong',row.advice));
        if (row.webLink) {
          const link=mailNode('a','Read in Outlook ↗');
          link.href=row.webLink; link.target='_blank'; link.rel='noopener noreferrer';
          card.append(link);
        }
        lane.append(card);
      }
      board.append(lane);
    });
  }
  function render() {
    const manual=mode==='manual', demo=mode==='demo', live=mode==='live';
    const label = demo?'Sample only':manual?'Pasted review':live?'Live':configured?'Not connected':'Setup needed';
    const badge=document.querySelector('[data-state="'+id+'"]');
    if (badge) badge.textContent=mode==='empty' && !configured?'Manual review':label;
    status.dataset.mode=mode;
    const message=note || (live?'Checked at '+mailTime.format(stamp)+' Auckland · Refreshes every 2 minutes while open. Priorities cover the latest 50 messages.':
      demo?'Fictional messages. No Outlook data is shown.':manual?'Only the previews you pasted are shown. This view does not sync.':
      configured?'Connect your work account for a read-only view.':'Automatic refresh needs Microsoft IT approval. You can review pasted mail now.');
    status.replaceChildren(mailNode('strong',label),mailNode('span',message));
    const numbers=[[total,'Inbox'],[unseen,'Unread'],[rows.length,'Reviewed'],[rows.filter(r=>r.priority==='Now').length,'Now']];
    stats.replaceChildren(...numbers.map(([value,title])=>{
      const stat=mailNode('div','');stat.append(mailNode('strong',mode==='empty'?'–':value??'–'),mailNode('span',title));return stat;
    }));
    connect.hidden=!configured || live || !form.hidden;
    connect.disabled=!ready || busy;
    el('.refresh').hidden=!live;
    el('.refresh').disabled=busy;
    el('.paste').hidden=live || !form.hidden || busy;
    el('.sample').hidden=live || manual || !form.hidden || busy;
    el('.sample').textContent=demo?'Hide sample':'Show sample';
    el('.clear-mail').hidden=!(manual || live);
    el('.clear-mail').textContent=live?'Disconnect':'Clear review';
    el('.mail-filter').hidden=mode==='empty';
    unread.parentElement.hidden=manual;
    board.hidden=mode==='empty' && !!settings?.preview;
    drawBoard();
  }
  function update(next,data={}) {
    const reuse=mode==='live' && next==='live';
    mode=next; total=data.total; unseen=data.unread; stamp=Date.now();
    rows=(data.messages||[]).map(m=>({
      subject:m.subject || '(No subject)',sender:m.from?.emailAddress?.name || m.from?.emailAddress?.address || '',
      isRead:m.isRead,webLink:m.webLink,...triageMail(m)
    }));
    const chosen=reuse?filter.value:'';
    if (!reuse) { search.value=''; unread.checked=false; }
    filter.replaceChildren(new Option('All categories',''));
    for (const name of [...new Set(rows.map(r=>r.category))].sort()) filter.append(new Option(name,name));
    filter.value=rows.some(r=>r.category===chosen)?chosen:'';
    render();
  }
  search.oninput=filter.onchange=unread.onchange=drawBoard;
  el('.paste').onclick=()=>{form.hidden=false;render();text.focus();};
  el('.cancel').onclick=()=>{form.hidden=true;text.value='';render();};
  form.onsubmit=e=>{
    e.preventDefault();
    const lines=text.value.split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
    if (!lines.length || lines.length>50) {
      text.setCustomValidity('Enter 1 to 50 non-empty lines.');text.reportValidity();return;
    }
    form.hidden=true;text.value='';note='';
    update('manual',{messages:lines.map(subject=>({subject,receivedDateTime:new Date()}))});
  };
  text.oninput=()=>text.setCustomValidity('');
  el('.sample').onclick=()=>{
    note='';
    if(mode==='demo') update('empty');
    else update('demo',{messages:exampleMail(id)});
  };

  // No automatic Microsoft login. The SDK is loaded only for a configured dashboard.
  async function init() {
    if(!configured || client || disposed) return;
    const epoch=generation;
    try {
      if(!window.workshopMsal) await loadMicrosoftLibrary();
      if(disposed || epoch!==generation) return;
      client=outlookClient(settings,window.workshopMsal);
      await client.init();
      if(disposed || epoch!==generation) return;
      ready=true;
    } catch { if(disposed || epoch!==generation) return; note='Microsoft sign-in could not start. Reload to retry.'; }
    render();
  }
  function schedule() {
    clearTimeout(timer);
    if (mode==='live' && active && !document.hidden && !disposed && !busy)
      timer=setTimeout(()=>refresh(false),Math.max(0,stamp+120000-Date.now()));
  }
  async function refresh(login) {
    if (!ready || busy || !active || disposed) return;
    const epoch=++generation;
    request=new AbortController();
    clearTimeout(timer);busy=true;
    note=login?'Choose your Microsoft work account.':'Checking Outlook…';
    if(login) update('empty'); else render();
    try {
      if(login) await client.connect(id,address);
      if(disposed || epoch!==generation) return;
      const data=await client.load(id,request.signal);
      if(disposed || epoch!==generation) return;
      note='';update('live',data);
    } catch(error) {
      if(disposed || epoch!==generation) return;
      note=error.userMessage || 'Outlook is unavailable. Connect again to retry.';
      update('empty');
    } finally {
      if(!disposed && epoch===generation) { busy=false;render();schedule(); }
    }
  }
  function reset() {
    generation++;clearTimeout(timer);request?.abort();client?.dispose();
    client=null;ready=false;busy=false;note='';text.value='';form.hidden=true;
    update('empty');
  }
  el('.clear-mail').onclick=()=>{reset();init();};
  connect.onclick=()=>refresh(true);
  el('.refresh').onclick=()=>refresh(false);
  document.addEventListener('visibilitychange',schedule);
  render();
  return {
    select(section) {
      active=section===id;
      if(active) init();
      schedule();
    },
    dispose() {
      disposed=true;
      document.removeEventListener('visibilitychange',schedule);
      reset();
    }
  };
}
