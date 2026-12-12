// The preview and authenticated handbook use the same navigation and cards.
// Counts describe the loaded checklists, never a live queue or invoice total.
function prepareHandbook(root) {
  const home = root.querySelector('#home');
  const rules = home.querySelector('.rules');
  const icons = {
    home: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
    exflow: '<path d="M6 3h12a1 1 0 0 1 1 1v17l-3.5-2-3.5 2-3.5-2L5 21V4a1 1 0 0 1 1-1ZM9 8h6M9 12h6"/>',
    receipt: '<path d="m12 2 9 5v10l-9 5-9-5V7Zm-9 5 9 5 9-5M12 12v10M7.5 4.5l9 5v4"/>',
    stock: '<path d="m12 2 10 5-10 5L2 7ZM2 12l10 5 10-5M2 17l10 5 10-5"/>',
    rules: '<path d="M12 2 4 5v6c0 5 3.6 8.7 8 11 4.4-2.3 8-6 8-11V5Zm-3.5 9.7 2.5 2.5 4.8-5"/>',
    arrow: '<path d="M4 12h16m-6-6 6 6-6 6"/>'
  };
  const icon = name => '<svg aria-hidden="true" viewBox="0 0 24 24" class="symbol">'+icons[name]+'</svg>';
  const cards = [
    {id:'exflow',nav:'ExFlow',title:'ExFlow invoices',tag:'Invoice',description:'Match the invoice, purchase order and receipt before approval.',count:root.querySelectorAll('#exflow .pc .ck').length || root.querySelectorAll('#exflow ol > li').length,unit:'checks',metric:'Invoice checks'},
    {id:'receipt',nav:'Receipts',title:'PO receipting',tag:'Receipt',description:'Check the parts delivered against an open purchase order.',count:root.querySelectorAll('#receipt ol.st > li').length,unit:'steps',metric:'Receipt steps'},
    {id:'stock',nav:'Stock',title:'Stock orders',tag:'Stock',description:'Prepare a purchase order from a supplier request.',count:root.querySelectorAll('#stock ol.st > li').length,unit:'steps',metric:'Stock steps'}
  ].filter(item=>root.querySelector('#'+item.id));
  if (rules) {
    const view = document.createElement('section');
    view.id='rules';
    view.className='view';
    view.innerHTML='<a href="#home" class="back">← Back to launchpad</a><h2>Workshop rules</h2>';
    view.append(rules);
    root.append(view);
    cards.push({id:'rules',nav:'Rules',title:'Workshop rules',tag:'Guide',description:'Review permissions, email checks and account security.',count:rules.children.length,unit:'rules'});
  }
  const nav = document.getElementById('sections');
  const links = [{id:'home',nav:'Home'},...cards];
  nav.innerHTML = links.map(item=>'<a href="#'+item.id+'">'+icon(item.id)+item.nav+'</a>').join('');
  nav.hidden = false;
  const metrics = cards.filter(c=>c.metric && c.count).map(c=>
    '<div><strong>'+c.count+'</strong><span>'+c.metric+'</span></div>').join('');
  const shortcuts = cards.map(c=>
    '<a class="launch '+(c.id==='rules'?'rules-card':c.id)+'" href="#'+c.id+'">'+
    '<div class="cap"><span class="symbol-box">'+icon(c.id)+'</span><span class="badge">'+c.tag+'</span></div>'+
    '<h2>'+c.title+'</h2><p>'+c.description+'</p>'+
    '<div class="edge"><span>Open guide '+icon('arrow')+'</span>'+
    (c.count?'<b>'+c.count+' '+c.unit+'</b>':'')+'</div></a>').join('');
  home.innerHTML='<div class="overview"><div><div class="eyebrow">AKL Workshop · Handbook</div>'+
    '<h1>Auckland Workshop Launchpad</h1><p>Choose a guide for the job you’re working on.</p></div>'+
    '<div class="metrics" aria-label="Checklist sizes">'+metrics+'</div></div>'+
    '<section class="tiles" aria-label="Workshop shortcuts">'+shortcuts+'</section>';
  const show = () => {
    const hash = location.hash.slice(1);
    const id = links.some(item=>item.id===hash) ? hash : 'home';
    root.querySelectorAll('.view').forEach(view=>view.classList.toggle('on',view.id===id));
    nav.querySelectorAll('a').forEach(link=>{
      if(link.hash==='#'+id) link.setAttribute('aria-current','page');
      else link.removeAttribute('aria-current');
    });
    window.scrollTo(0,0);
  };
  show();
  return show;
}
