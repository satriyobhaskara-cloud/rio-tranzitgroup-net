// The preview and authenticated handbook use the same navigation and cards.
// Counts describe the loaded checklists, never a live queue or invoice total.
function prepareHandbook(root, settings, repairs) {
  const home = root.querySelector('#home');
  const rules = home.querySelector('.rules');
  const icons = {
    alpha:'<path d="M3 5h18v14H3zM3 6l9 7 9-7M3 18l6-7M21 18l-6-7"/>',
    bravo:'<path d="M3 13h5l2 3h4l2-3h5M3 13l3-9h12l3 9v7H3zM9 8h6"/>',
    home: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
    exflow: '<path d="M6 3h12a1 1 0 0 1 1 1v17l-3.5-2-3.5 2-3.5-2L5 21V4a1 1 0 0 1 1-1ZM9 8h6M9 12h6"/>',
    foxtrot: '<path d="M21 7a6 6 0 0 1-7.7 5.8L6 20.1A2.2 2.2 0 1 1 2.9 17l7.3-7.3A6 6 0 0 1 18 2.3l-4 4 3.6 3.6L21 6.5Z"/>',
    receipt: '<path d="m12 2 9 5v10l-9 5-9-5V7Zm-9 5 9 5 9-5M12 12v10M7.5 4.5l9 5v4"/>',
    stock: '<path d="m12 2 10 5-10 5L2 7ZM2 12l10 5 10-5M2 17l10 5 10-5"/>',
    rules: '<path d="M12 2 4 5v6c0 5 3.6 8.7 8 11 4.4-2.3 8-6 8-11V5Zm-3.5 9.7 2.5 2.5 4.8-5"/>',
    arrow: '<path d="M4 12h16m-6-6 6 6-6 6"/>'
  };
  const icon = name => '<svg aria-hidden="true" viewBox="0 0 24 24" class="symbol">'+icons[name]+'</svg>';
  const cards = [
    {id:'alpha',nav:'Alpha',title:'AKL Workshop inbox',mail:true,description:'Sort supplier requests, quotes and work orders by priority.'},
    {id:'bravo',nav:'Bravo',title:'Rio’s inbox',mail:true,description:'Check direct requests, delivery updates and follow-ups.'},
    {id:'exflow',nav:'Echo',title:'ExFlow invoices',description:'Match invoices to purchase orders and receipts.',count:root.querySelectorAll('#exflow .pc .ck').length || root.querySelectorAll('#exflow ol > li').length,unit:'checks',metric:'Invoice checks'},
    {id:'foxtrot',nav:'Foxtrot',title:'Fix Panel Insurance Accident Repair',repair:true,description:'Track damage, quotes and repair progress through to the insurance report.',count:4,unit:'stages'},
    {id:'receipt',nav:'Romeo',title:'PO receipting',description:'Check deliveries and quantities against an open PO.',count:root.querySelectorAll('#receipt ol.st > li').length,unit:'steps',metric:'Receipt steps'},
    {id:'stock',nav:'Sierra',title:'Stock orders',description:'Prepare a stock purchase order from a supplier request.',count:root.querySelectorAll('#stock ol.st > li').length,unit:'steps',metric:'Stock steps'},
    {id:'rules',nav:'Whiskey',title:'Workshop rules',description:'Review approvals, email checks and account security.',count:rules?.children.length,unit:'rules'}
  ].filter(item=>item.repair || item.mail || (item.id==='rules' ? rules : root.querySelector('#'+item.id)));
  const nav = document.getElementById('sections');
  const links = [{id:'home',nav:'Home'},...cards];
  nav.innerHTML = links.map(item=>'<a href="#'+item.id+'" title="'+(item.title || 'Launchpad')+'">'+icon(item.id)+item.nav+'</a>').join('');
  nav.hidden = false;
  const metrics = cards.filter(c=>c.metric && c.count).map(c=>
    '<div><strong>'+c.count+'</strong><span>'+c.metric+'</span></div>').join('');
  const shortcuts = cards.map(c=>
    '<a class="launch theme-'+c.id+'" href="#'+c.id+'">'+
    '<div class="cap"><span class="symbol-box">'+icon(c.id)+'</span><span class="badge">'+(c.repair?'Repairs':c.mail?'Outlook':'Handbook')+'</span></div>'+
    '<h2>'+c.nav+' <span>'+c.title+'</span></h2><p>'+c.description+'</p>'+
    '<div class="edge"><span>Open '+(c.repair?'repairs':c.mail?'dashboard':'guide')+' '+icon('arrow')+'</span>'+
    (c.count?'<b>'+c.count+' '+c.unit+'</b>':c.mail?'<b data-state="'+c.id+'">Manual review</b>':'')+'</div></a>').join('');
  const inboxes = [];
  let foxtrot;
  for (const c of cards) {
    let view = root.querySelector('#'+c.id);
    if (!view) {
      view = document.createElement('section');
      view.id = c.id;
      view.className = 'view';
      root.append(view);
    }
    if (c.id==='rules') view.append(rules);
    view.querySelector('.back')?.remove();
    view.classList.toggle('theme-'+c.id,true);
    const intro = document.createElement('div');
    intro.className = 'portal';
    intro.innerHTML = '<a href="#home" class="back">← Launchpad</a><div class="portal-head">'+
      '<div><div class="portal-name"><span>'+icon(c.id)+c.nav+'</span>'+(c.repair?'Panel repairs':c.mail?'Outlook':'Workshop handbook')+'</div>'+
      '<h1>'+c.title+'</h1><p>'+c.description+'</p></div>'+
      (c.mail?'<div class="mail-stats"></div>':c.count?'<div class="guide-stat"><strong>'+c.count+'</strong>'+c.unit+'</div>':'')+'</div>';
    view.prepend(intro);
    if (c.repair) foxtrot = repairPanel(view,repairs);
    if (c.mail) inboxes.push(mailDashboard(view,c.id,settings));
  }
  home.innerHTML='<div class="overview"><div><div class="eyebrow">AKL Workshop · Home</div>'+
    '<h1>Auckland Workshop Launchpad</h1><p>Choose an inbox, track a repair or open a workshop guide.</p></div>'+
    '<div class="metrics" aria-label="Checklist sizes">'+metrics+'</div></div>'+
    '<section class="tiles" aria-label="Workshop shortcuts">'+shortcuts+'</section>';
  const show = () => {
    const current = links.find(item=>item.id===location.hash.slice(1)) || links[0];
    root.querySelectorAll('.view').forEach(view=>view.classList.toggle('on',view.id===current.id));
    nav.querySelectorAll('a').forEach(link=>{
      if(link.hash==='#'+current.id) link.setAttribute('aria-current','page');
      else link.removeAttribute('aria-current');
    });
    document.title = current.nav+' · AKL Workshop';
    document.body.dataset.section=current.id;
    inboxes.forEach(inbox=>inbox.select(current.id));
    if (current.id==='foxtrot') foxtrot.open();
    window.scrollTo(0,0);
  };
  show.canLeave = foxtrot.canLeave;
  show.dispose = () => {
    foxtrot.dispose();
    inboxes.forEach(inbox=>inbox.dispose());
    document.title='Handbook · AKL Workshop';
    delete document.body.dataset.section;
  };
  show();
  return show;
}
