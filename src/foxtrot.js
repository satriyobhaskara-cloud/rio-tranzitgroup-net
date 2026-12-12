// The same schema drives the editor, portable files and printable summary.
const repairSteps = [
  {title:'Damage report',hint:'Identify the vehicle and record the visible damage.',fields:[
    ['fleet','Fleet number'],['plate','Registration'],['incident','Accident date','date'],
    ['location','Accident location'],['workOrder','Work order'],['evidence','Photo or evidence reference'],
    ['damage','Damage and affected panels','notes']
  ]},
  {title:'Quote / Panel Quote',hint:'Record the repairer’s quote, scope and amount.',fields:[
    ['quoteType','Quote type',['Quote','Panel Quote']],['repairer','Panel repairer'],['quoteRef','Quote number'],
    ['quoteDate','Quote date','date'],['estimate','Quoted amount (NZD)','money'],['basis','Amount basis',['GST inclusive','GST exclusive','Unspecified']],
    ['scope','Quoted work','notes']
  ]},
  {title:'On Progress',hint:'Track the repair, expected return and outstanding work.',fields:[
    ['progress','Repair status',['Awaiting approval','Booked','In workshop','Waiting for parts','Completed']],
    ['start','Repair start','date'],['expected','Expected return','date'],['finished','Completion date','date'],
    ['log','Progress notes and next steps','notes']
  ]},
  {title:'Panel Insurance Report',hint:'Review the full repair history before printing or saving a PDF.',fields:[
    ['insurer','Insurer'],['claim','Claim reference'],['invoice','Final invoice number'],
    ['cost','Final amount (NZD)','money'],['reportDate','Report date','date'],['prepared','Prepared by'],
    ['outcome','Repair outcome and outstanding items','notes']
  ]}
];
const repairFields = repairSteps.flatMap(step=>step.fields);
const repairLimit = type=>type==='notes'?2400:type==='date'?10:type==='money'?12:120;
function readRepair(raw) {
  if (!raw || raw.format!=='foxtrot-v1' || !Number.isInteger(raw.stage) || !repairSteps[raw.stage] ||
      Object.keys(raw).length!==repairFields.length+2) throw Error('Unknown repair format');
  const record={format:raw.format,stage:raw.stage};
  for (const [key,label,type] of repairFields) {
    const value=raw[key];
    if (typeof value!=='string' || value.length>repairLimit(type) || (type!=='notes' && /[\r\n]/.test(value)))
      throw Error('Invalid '+label);
    if (value && Array.isArray(type) && !type.includes(value)) throw Error('Invalid choice');
    if (value && type==='date' && (!/^[1-9]\d{3}-\d\d-\d\d$/.test(value) ||
        !Number.isFinite(Date.parse(value)) || new Date(value).toISOString().slice(0,10)!==value)) throw Error('Invalid date');
    if (value && type==='money' && !/^\d{1,9}(\.\d{1,2})?$/.test(value)) throw Error('Invalid amount');
    record[key]=value;
  }
  if (!record.fleet.trim() && !record.plate.trim()) throw Error('Missing vehicle');
  return record;
}

function repairPanel(view,store) {
  const node=(tag,content,css)=>{
    const n=document.createElement(tag);
    if(css) n.className=css;
    n.textContent=content;
    return n;
  };
  const el=selector=>view.querySelector(selector);
  const shell=node('div','','fx');
  shell.innerHTML = `
    <div class="fx-tools">
      <button class="fx-new fx-primary">＋ New repair</button>
      <button class="fx-open">Open file</button><input type="file" accept=".json,application/json" hidden>
      <input type="search" placeholder="Search fleet, registration or claim" aria-label="Search saved repairs" autocomplete="off">
      <button class="fx-refresh">Refresh</button>
    </div>
    <p class="fx-message" role="status"></p>
    <div class="fx-list">
      <div class="fx-board"></div>
      <button class="fx-more" hidden>Load older repairs</button>
    </div>
    <div class="fx-editor" hidden>
      <div class="fx-steps" aria-label="Repair stages"></div>
      <form autocomplete="off" novalidate>
        <fieldset>
          <div class="fx-line"><h2 tabindex="-1"></h2><button type="button" class="fx-close">Back to board</button></div>
          <p class="fx-hint"></p>
          <div class="fx-fields"></div>
          <div class="fx-report"></div>
          <div class="fx-buttons">
            <button type="button" class="fx-prev">← Previous</button>
            <button type="button" class="fx-next">Next →</button>
            <button type="button" class="fx-print">Print / Save PDF</button>
          </div>
          <div class="fx-savebar">
            <label>Save at stage<select class="fx-stage"></select></label>
            <button type="button" class="fx-download">Download file</button>
            <button type="submit" class="fx-primary fx-save">Save to cloud</button>
          </div>
        </fieldset>
      </form>
      <p class="fx-feedback" role="status"></p>
      <p class="fx-privacy">Keep downloaded files private. No report is sent to an insurer.</p>
    </div>`;
  view.append(shell);
  const board=el('.fx-board'),list=el('.fx-list'),tools=el('.fx-tools'),message=el('.fx-message');
  const editor=el('.fx-editor'),form=el('form'),stage=el('.fx-stage'),hint=el('.fx-hint'),feedback=el('.fx-feedback');
  const file=el('input[type=file]'),search=el('[type=search]'),report=el('.fx-report');
  const controls={},steps=[],groups=[];
  let records=[],cursor=null,selected=null,step=0,dirty=false,loading=false,saving=false,started=false,disposed=false;
  let unavailable=false,skipped=0;
  const money=new Intl.NumberFormat('en-NZ',{style:'currency',currency:'NZD'});
  const date=new Intl.DateTimeFormat('en-NZ',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});
  const vehicle=r=>[r.fleet && 'Fleet '+r.fleet,r.plate].filter(Boolean).join(' · ');
  const notice=store?'Cloud records are shared with both workshop administrators.':'Offline preview · Open a file or start a repair and download it to keep a copy.';
  el('.fx-save').hidden=el('.fx-refresh').hidden=search.hidden=!store;
  function showBoard() {
    const term=search.value.toLowerCase().trim();
    board.replaceChildren();
    const matches=records.filter(({record:r})=>[r.fleet,r.plate,r.claim,r.repairer,r.workOrder,r.quoteRef].some(x=>x.toLowerCase().includes(term)));
    repairSteps.forEach(({title,hint},index)=>{
      const lane=node('section','','fx-lane');
      const rows=matches.filter(row=>row.record.stage===index);
      const titlebar=node('h3','');
      titlebar.append(node('span',String(index+1).padStart(2,'0')),node('b',title),node('small',loading?'…':unavailable || !store?'–':rows.length));
      lane.append(titlebar);
      if(!rows.length) lane.append(node('p',term?'No matches':hint,'fx-empty'));
      for(const row of rows) {
        const r=row.record;
        const item=node('button','','fx-item');
        item.append(node('b',vehicle(r)), node('span',r.claim?'Claim '+r.claim:r.workOrder?'Work order '+r.workOrder:''));
        item.append(node('span',r.progress || r.repairer || r.damage || 'Open record'));
        if(r.incident) item.append(node('small',date.format(new Date(r.incident))));
        item.onclick=()=>edit(row);
        lane.append(item);
      }
      board.append(lane);
    });
    el('.fx-more').hidden=!cursor || loading;
  }
  async function load(older=false) {
    if(loading || !store || disposed) return;
    loading=true;
    message.textContent='Loading saved repairs…';
    el('.fx-refresh').disabled=true;
    showBoard();
    try {
      const page=await store.list(older?cursor:null);
      if(disposed) return;
      unavailable=false;
      skipped=(older?skipped:0)+page.skipped;
      records=older?records.concat(page.rows.filter(row=>!records.some(old=>row.id===old.id))):page.rows;
      cursor=page.cursor;
      message.textContent=(records.length?records.length+' saved '+(records.length===1?'repair':'repairs')+' loaded. ':'')+
        (cursor?'More records available. ':'')+(skipped?skipped+' unreadable records skipped. ':'')+notice;
    } catch {
      records=[];cursor=null;unavailable=true;
      message.textContent='Could not load cloud records. Refresh to retry or work with a private file.';
    } finally {
      loading=false;
      if(!disposed) {el('.fx-refresh').disabled=false;showBoard();}
    }
  }
  const format=(value,type)=>value?(type==='money'?money.format(Number(value)):type==='date'?date.format(new Date(value)):value):'—';
  function summary() {
    report.replaceChildren(node('div','AKL Workshop · Foxtrot','fx-brand'),node('h2','Panel Insurance Report'));
    report.append(node('p',vehicle(values()) || 'Vehicle details pending','fx-vehicle'));
    repairSteps.forEach(({title,fields},i)=>{
      const segment=node('section','');
      segment.append(node('h3',i===3?'Insurance and outcome':title));
      const entries=node('dl','');
      for(const [key,label,type] of fields) {
        const pair=node('div','');
        pair.append(node('dt',label),node('dd',format(controls[key].value,type)));
        entries.append(pair);
      }
      segment.append(entries);
      report.append(segment);
    });
  }
  function drawStep(index,focus=true) {
    step=index;
    groups.forEach((group,i)=>{
      group.hidden=i!==step;
      if(i===step) steps[i].setAttribute('aria-current','step');else steps[i].removeAttribute('aria-current');
    });
    const heading=el('.fx-line h2');
    heading.textContent=repairSteps[step].title;
    hint.textContent=repairSteps[step].hint;
    el('.fx-prev').hidden=step===0;
    el('.fx-next').hidden=step===3;
    el('.fx-print').hidden=report.hidden=step!==3;
    if(step===3) summary();
    if(focus) {heading.focus({preventScroll:true});editor.scrollIntoView({block:'start'});}
  }
  function values() {
    const data={format:'foxtrot-v1',stage:Number(stage.value)};
    for (const [key] of repairFields) data[key]=controls[key].value.trim();
    return data;
  }
  function validate() {
    const data=values();
    controls.fleet.setCustomValidity(data.fleet || data.plate?'':'Enter a fleet number or registration.');
    for(const [i,group] of groups.entries()) {
      const invalid=group.querySelector(':invalid');
      if(invalid) {drawStep(i);invalid.reportValidity();return;}
    }
    try {return readRepair(data);}
    catch {feedback.textContent='Check dates and amounts before saving.';}
  }
  function change() {
    controls.fleet.setCustomValidity('');
    dirty=true;
    feedback.textContent='Unsaved changes';
    if(step===3) summary();
  }
  repairSteps.forEach(({title,fields},index)=>{
    stage.append(new Option(title,index));
    const button=node('button','','fx-step');
    button.append(node('span',String(index+1).padStart(2,'0')),node('b',title));
    button.onclick=()=>{ if(!saving) drawStep(index); };
    steps.push(button);
    el('.fx-steps').append(button);
    const group=node('div','','fx-group');
    for(const [key,label,type] of fields) {
      const wrapper=node('label',label,type==='notes'?'fx-wide':'');
      const input=document.createElement(type==='notes'?'textarea':Array.isArray(type)?'select':'input');
      input.name=key;
      if(Array.isArray(type)) {
        input.append(new Option('Choose…',''));
        for(const choice of type)input.append(new Option(choice,choice));
      } else {
        input.maxLength=repairLimit(type);
        if(type==='date') {input.type='date';input.min='1000-01-01';input.max='9999-12-31';}
        if(type==='money') {input.inputMode='decimal';input.pattern='[0-9]{1,9}([.][0-9]{1,2})?';input.placeholder='0.00';input.title='Enter an amount with up to two decimal places.';}
        if(type==='notes') input.rows=4;
      }
      controls[key]=input;
      wrapper.append(input);
      group.append(wrapper);
    }
    groups.push(group);
    el('.fx-fields').append(group);
  });
  function edit(row,copy=false) {
    selected=copy?null:row;
    dirty=copy;
    feedback.textContent=copy?'Opened a private copy. Saving to the cloud creates a new repair.':row?'Cloud record opened.':store?'Enter a fleet number or registration to save a draft.':'Offline preview · Download your file to keep a copy.';
    for(const [key] of repairFields) controls[key].value=row?.record[key] || '';
    controls.fleet.setCustomValidity('');
    stage.value=String(row?.record.stage || 0);
    list.hidden=tools.hidden=message.hidden=true;
    editor.hidden=false;
    drawStep(Number(stage.value));
  }
  function canLeave() {
    return !saving && (!dirty || confirm('Discard unsaved Foxtrot changes? Download a file or save to the cloud first to keep them.'));
  }
  function warn(e) {
    if(dirty || saving) { e.preventDefault();e.returnValue=''; }
  }
  window.addEventListener('beforeunload',warn);
  el('.fx-new').onclick=()=>edit(null);
  el('.fx-open').onclick=()=>file.click();
  file.onchange=async()=>{
    const source=file.files[0];file.value='';
    if(!source) return;
    try {
      if(source.size>100000) throw Error('File too large');
      const record=readRepair(JSON.parse(await source.text()));
      if(!disposed && editor.hidden) edit({record},true);
    } catch {message.textContent='Choose a valid Foxtrot JSON file downloaded from this workshop.';}
  };
  search.oninput=showBoard;
  el('.fx-refresh').onclick=()=>load();
  el('.fx-more').onclick=()=>load(true);
  el('.fx-close').onclick=()=>{
    if(!canLeave()) return;
    dirty=false;selected=null;
    form.reset();report.replaceChildren();
    editor.hidden=true;
    list.hidden=tools.hidden=message.hidden=false;
    showBoard();window.scrollTo(0,0);
  };
  form.oninput=change;
  el('.fx-prev').onclick=()=>drawStep(step-1);
  el('.fx-next').onclick=()=>{
    if(Number(stage.value)===step) {stage.value=String(step+1);change();}
    drawStep(step+1);
  };
  el('.fx-print').onclick=()=>{if(validate()) {summary();window.print();}};
  el('.fx-download').onclick=()=>{
    const data=validate();
    if(!data) return;
    const link=document.createElement('a');
    const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
    link.href=url;link.download='foxtrot-'+new Date().toISOString().replace(/[:.]/g,'-')+'.json';
    link.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
    dirty=false;
    feedback.textContent='File download requested. Check Downloads before leaving. Cloud records are unchanged.';
  };
  form.onsubmit=async e=>{
    e.preventDefault();
    if(!store || saving || disposed) return;
    const data=validate();
    if(!data) return;
    const fieldset=el('fieldset');
    saving=fieldset.disabled=true;
    feedback.textContent='Saving to the workshop…';
    try {
      const saved=await store.save(data,selected);
      if(disposed) return;
      selected=saved;
      records=[saved,...records.filter(item=>item.id!==saved.id)];
      dirty=false;
      feedback.textContent='Saved to cloud · '+repairSteps[data.stage].title;
      message.textContent=unavailable?'Cloud save succeeded. Refresh to load other records.':notice;
      search.value='';
    } catch(error) {
      feedback.textContent=error.code==='repair-conflict'?'A newer version exists. Download your changes, return to the board and refresh before editing again.':
        'Cloud save failed. Your edits are still here. Check your connection or download a file.';
    } finally {saving=fieldset.disabled=false;}
  };
  return {
    canLeave,
    open(){if(!started){started=true;message.textContent=notice;showBoard();load();}},
    dispose(){disposed=true;window.removeEventListener('beforeunload',warn);form.reset();records=[];selected=cursor=null;shell.replaceChildren();}
  };
}
