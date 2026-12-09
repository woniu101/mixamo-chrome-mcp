(() => {
  if (globalThis.__mixamoChromeMcpInstalled) return;
  globalThis.__mixamoChromeMcpInstalled = true;
  const text = element => element?.textContent?.replace(/\s+/g, ' ').trim() || '';
  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
  async function until(check, message, timeout = 18000) {
    const start = Date.now();
    while (Date.now() - start < timeout) { const value = check(); if (value) return value; await sleep(150); }
    throw new Error(message);
  }
  function isLoggedIn() {
    return [...document.querySelectorAll('a,button')].some(el => /^log\s*out$/i.test(text(el))) &&
      ![...document.querySelectorAll('a,button')].some(el => /^log\s*in$/i.test(text(el)));
  }
  function requireLogin() { if (!isLoggedIn()) throw new Error('AUTH_REQUIRED: sign in normally in this Chrome tab, then reconnect.'); }
  function cards() {
    return [...document.querySelectorAll('.product-animation')].map(element => {
      const image = element.querySelector('.product-image img');
      return { id: image?.getAttribute('src')?.match(/\/motions\/(\d+)\//)?.[1] || '', name: text(element.querySelector('p.text-capitalize') || element.querySelector('p')), description: text(element.querySelector('.product-metadata')), selected: element.classList.contains('product-selected') };
    }).filter(value => value.id && value.name);
  }
  function parameters() {
    const settings = document.querySelector('.animation-settings');
    if (!settings) return { available: false, controls: [] };
    const occurrences = new Map();
    const controls = [...settings.querySelectorAll('input[name]')].filter(el => el.type !== 'range').map(el => {
      const index = occurrences.get(el.name) || 0; occurrences.set(el.name, index + 1);
      return { name: el.name, index, type: el.type, value: el.type === 'checkbox' ? el.checked : el.value, min: el.getAttribute('min'), max: el.getAttribute('max'), step: el.getAttribute('step'), disabled: el.disabled };
    });
    return { available: controls.length > 0, controls };
  }
  function state() {
    const selected = cards().find(card => card.selected) || null;
    return { origin: location.origin, route: location.hash, logged_in: isLoggedIn(), character: text(document.querySelector('.product-nav h2 strong')) || text(document.querySelector('.product-nav h2')), selected_animation: selected, active_animation:text(document.querySelector('.animation-settings-header h3')),preview_ready:animationReady(selected?.name), parameters: parameters(), visible_animation_count: cards().length };
  }
  function animationReady(name) {
    const active=text(document.querySelector('.animation-settings-header h3'));
    const loading=[...document.querySelectorAll('.viewer-holder h5')].some(el=>/loading/i.test(text(el)));
    return !loading && !!active && (!name || active===name) && Number(text(document.querySelector('.playback-frames-total')))>0;
  }
  function signature() { return JSON.stringify(cards().map(card => card.id)); }
  function characters() {
    return [...document.querySelectorAll('.product-character')].map(el => ({
      id: el.querySelector('img')?.getAttribute('src')?.match(/\/characters\/([a-f0-9-]{36})\//i)?.[1] || '',
      name: text(el.querySelector('p.text-capitalize') || el.querySelector('p')),
      selected: el.classList.contains('product-selected')
    })).filter(item => item.id && item.name);
  }
  function previewState() {
    return {available:!!document.querySelector('.viewer canvas'),playing:!!document.querySelector('.playback-buttons .fa-pause'),frame:Number(document.querySelector('.playback-frames-current')?.value),total_frames:Number(text(document.querySelector('.playback-frames-total'))),skeleton:document.querySelector('.display-controls [data-cooltip]')?.getAttribute('data-cooltip'),camera_controls:[...document.querySelectorAll('.camera-controls [data-cooltip]')].map(el=>({name:el.getAttribute('data-cooltip'),active:el.classList.contains('active')}))};
  }
  let upload = null;
  function rigElements() {
    return [...document.querySelectorAll('.autorig-modal button,.autorig-modal select,.autorig-modal input:not([type=file]):not([type=hidden])')].filter(el=>el.getBoundingClientRect().width>0);
  }
  function rigControl(el,index) {
    const label=text(el)||el.getAttribute('aria-label')||el.getAttribute('title')||el.name||'';
    return {index,key:JSON.stringify([el.tagName,el.type||'',el.name||'',label,el.className,el.tagName==='BUTTON'?el.value:'']),label,type:el.tagName==='SELECT'?'select':el.type,disabled:el.disabled,value:el.type==='checkbox'?el.checked:el.value,options:el.tagName==='SELECT'?[...el.options].map(x=>({value:x.value,label:text(x)})):undefined};
  }
  function rigStage(message,progress) {
    if(/error|unable|failed/i.test(message))return 'error';
    if(/processing character|uploading|auto-rigging…|please wait|just a moment/i.test(message)||progress!==null&&progress!==undefined)return 'processing';
    if(/place.*marker|chin|wrists|elbows|knees|groin/i.test(message))return 'needs_markers';
    if(/review/i.test(message))return 'review_required';
    if(/proceed with this new character/i.test(message))return 'character_confirmation';
    if(/orient.*front face forward/i.test(message))return 'orientation_required';
    return 'awaiting_file_or_input';
  }
  function uploadState() {
    const modal = document.querySelector('.autorig-modal');
    if (!modal) return { dialog_open: false, state: 'no_upload_dialog', character: state().character, note: 'No upload completion can be inferred from a closed dialog.' };
    const message = text(modal);
    const progress = modal.querySelector('[aria-valuenow]');
    const value = progress?.getAttribute('aria-valuenow');
    const rect=modal.getBoundingClientRect();
    return { dialog_open: true, state:rigStage(message,value), progress: value === null || value === undefined ? null : Number(value), message: message.slice(0, 2200), dialog_bounds:{x:rect.x,y:rect.y,width:rect.width,height:rect.height}, controls:rigElements().map(rigControl), buttons:[...modal.querySelectorAll('button')].map(el=>({label:text(el)||el.getAttribute('aria-label')||'',disabled:el.disabled})) };
  }
  async function execute(action, args = {}) {
    if (action === 'status') return { ...state(), content_protocol: 4 };
    requireLogin();
    if (action === 'preview') {
      if(!document.querySelector('.viewer canvas'))throw new Error('Preview unavailable');
      const before=previewState();
      if(args.action==='status')return before;
      if(['play','pause'].includes(args.action)){
        const target=args.action==='play';
        if(before.playing!==target){
          const control=document.querySelector('.playback-buttons .fa-play,.playback-buttons .fa-pause');
          if(!control)throw new Error('Playback control unavailable');
          control.click();await until(()=>previewState().playing===target,'Playback state did not change',3000);
        }
      }else if(args.action==='frame'){
        await until(()=>previewState().total_frames>0,'PREVIEW_LOADING: clip frames are not ready. Inspect the original selection before retrying.',18000);
        const current=previewState();
        if(!Number.isInteger(args.frame)||args.frame<0||args.frame>current.total_frames)throw new Error('Frame outside current clip');
        await execute('preview',{action:'pause'});
        const input=document.querySelector('.playback-frames-current');
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,String(args.frame));
        input.dispatchEvent(new Event('change',{bubbles:true}));
        input.dispatchEvent(new FocusEvent('blur',{bubbles:true}));
        await until(()=>previewState().frame===args.frame,'Frame was not applied',3000);
        // Mixamo resumes playback on committing the frame field. Stop it again
        // in the same task so a frame request yields a stationary inspection.
        await execute('preview',{action:'pause'});
        await until(()=>!previewState().playing && previewState().frame===args.frame,'Frame did not remain paused',3000);
      }else{
        const labels={reset_camera:'Reset Camera',follow_camera:'Toggle Follow Camera',rotate:'Rotate',pan:'Pan',zoom:'Zoom'};
        let control;
        if(args.action==='skeleton'){
          if(typeof args.enabled!=='boolean')throw new Error('Skeleton requires enabled boolean');
          control=document.querySelector('.display-controls [data-cooltip]');
          if(!control || !/^(Enable|Disable) Skeleton View$/.test(control.getAttribute('data-cooltip')))throw new Error('Unknown skeleton control');
          const enabled=control.getAttribute('data-cooltip').startsWith('Disable');
          if(enabled===args.enabled)return previewState();
        }else{
          if(!Object.hasOwn(labels,args.action))throw new Error('Unsupported preview action');
          control=[...document.querySelectorAll('.camera-controls [data-cooltip]')].find(el=>el.getAttribute('data-cooltip')===labels[args.action]);
        }
        if(!control)throw new Error('Preview control missing');
        control.click();
        if(args.action==='skeleton')await until(()=>previewState().skeleton===(args.enabled?'Disable':'Enable')+' Skeleton View','Skeleton state did not change',3000);
      }
      return {before,after:previewState(),note:'UI controls read back; inspect screenshot to verify rendered result.'};
    }
    if (action === 'catalog') {
      if (!['characters','animations'].includes(args.kind) || !Number.isInteger(args.page) || args.page < 1 || args.page > 10000 || typeof args.query !== 'string' || args.query.length > 120) throw new Error('Invalid catalog arguments');
      const params = new URLSearchParams({page:String(args.page), type:args.kind === 'characters' ? 'Character' : 'Motion,MotionPack',query:args.query});
      const hash = `/?${params}`;
      if (location.hash !== '#'+hash) {
        const before = JSON.stringify([characters(),cards()]);
        location.hash = hash;
        await until(() => JSON.stringify([characters(),cards()]) !== before && (characters().length || cards().length || /no results|no assets found/i.test(document.body.innerText)), 'CATALOG_TIMEOUT: inspect the current page.');
      }
      return {kind:args.kind, page:args.page, query:args.query, items:args.kind==='characters'?characters():cards(), pagination:text(document.querySelector('.search-description'))};
    }
    if (action === 'select_character') {
      if (!/^[a-f0-9-]{36}$/i.test(args.character_id || '')) throw new Error('Invalid character ID');
      const card = [...document.querySelectorAll('.product-character')].find(el => el.querySelector('img')?.getAttribute('src')?.includes(`/characters/${args.character_id}/`));
      if (!card) throw new Error('Character is not on the visible catalog page.');
      const before = state().character;
      const name = text(card.querySelector('p'));
      card.click();
      await until(() => state().character === name || [...document.querySelectorAll('.modal-dialog button')].some(el=>/^use this character$/i.test(text(el))), 'CHARACTER_SELECTION_TIMEOUT');
      const confirm = [...document.querySelectorAll('.modal-dialog button')].find(el=>/^use this character$/i.test(text(el)));
      if (confirm) { confirm.click(); await until(()=>state().character===name, 'CHARACTER_CONFIRM_TIMEOUT'); }
      return {...state(), previous_character:before};
    }
    if (action === 'upload_begin') {
      if (!/^[\w-]{8,80}$/.test(args.request_id||'') || !/\.(fbx|obj|zip)$/i.test(args.name||'') || /[\\/]/.test(args.name) || !Number.isInteger(args.size) || args.size < 1 || args.size > 128*1024*1024 || !/^[a-f0-9]{64}$/.test(args.sha256||'')) throw new Error('Invalid upload metadata');
      if(upload?.state==='submitted' && !document.querySelector('.autorig-modal') && upload.request_id!==args.request_id)upload=null;
      if (upload) {
        if (upload.request_id!==args.request_id || upload.sha256!==args.sha256) throw new Error('Another upload exists. Inspect it before starting another.');
        return {request_id:upload.request_id, state:upload.state, received:upload.received};
      }
      await execute('open_upload');
      upload = {...args, chunks:[], received:0, state:'receiving'};
      return {request_id:args.request_id,state:upload.state,received:0};
    }
    if (action === 'upload_chunk') {
      if (!upload || upload.request_id!==args.request_id || upload.state!=='receiving' || args.offset!==upload.received || typeof args.data!=='string' || args.data.length>180000 || !/^[A-Za-z0-9+/]*={0,2}$/.test(args.data)) throw new Error('Invalid upload chunk or offset');
      const bytes = Uint8Array.from(atob(args.data),x=>x.charCodeAt(0));
      if (upload.received+bytes.length>upload.size) throw new Error('Upload exceeds declared size');
      upload.chunks.push(bytes); upload.received+=bytes.length;
      return {request_id:upload.request_id,received:upload.received};
    }
    if (action === 'upload_commit') {
      if (!upload || upload.request_id!==args.request_id) throw new Error('Unknown upload request');
      if (upload.state!=='receiving') return {request_id:upload.request_id,state:upload.state,dialog:uploadState()};
      if (upload.received!==upload.size) throw new Error('Incomplete upload');
      const file = new File(upload.chunks,upload.name,{type:'application/octet-stream'});
      const digest = [...new Uint8Array(await crypto.subtle.digest('SHA-256',await file.arrayBuffer()))].map(x=>x.toString(16).padStart(2,'0')).join('');
      if (digest!==upload.sha256) throw new Error('File hash mismatch; nothing uploaded');
      const input = document.querySelector('.autorig-modal input[type=file]');
      if (!input) throw new Error('Upload file input unavailable');
      const dt = new DataTransfer(); dt.items.add(file);
      upload.state='submitted'; upload.chunks=[]; // Claim before triggering a network operation.
      input.files=dt.files; input.dispatchEvent(new Event('change',{bubbles:true}));
      return {request_id:upload.request_id,state:'submitted',bytes:file.size,dialog:uploadState(), note:'File selection submitted. Poll upload_status; not a rigging success claim.'};
    }
    if(action==='rig_control'){
      const el=rigElements()[args.index];
      if(!Number.isInteger(args.index)||!el||rigControl(el,args.index).key!==args.expected_key||el.disabled)throw new Error('Rig controls changed; read upload_status before acting');
      if(el.tagName==='SELECT'){
        if(typeof args.value!=='string'||![...el.options].some(x=>x.value===args.value))throw new Error('Choose a current option value');
        Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(el,args.value);
        el.dispatchEvent(new Event('change',{bubbles:true}));
      }else if(el.type==='checkbox'){
        if(typeof args.value!=='boolean')throw new Error('Checkbox requires boolean');
        if(el.checked!==args.value)el.click();
      }else if(el.tagName==='BUTTON'||el.type==='radio')el.click();
      else throw new Error('Unsupported rig control type');
      return {control:rigControl(el,args.index),dialog:uploadState(),note:'Control requested. Poll status and inspect preview before advancing.'};
    }
    if (action === 'rig_action') {
      const modal=document.querySelector('.autorig-modal');
      if (!modal) throw new Error('No auto-rig dialog is open');
      const labels={next:/^next$/i,back:/^back$/i,close:/^(close|cancel)$/i};
      if (!labels[args.action]) throw new Error('Invalid rig action');
      const buttons=[...modal.querySelectorAll('button')].filter(el=>!el.disabled && (labels[args.action].test(text(el)) || args.action==='close' && el.classList.contains('close')));
      if (buttons.length!==1) throw new Error('No unique enabled button for requested rig action');
      const before=uploadState(); buttons[0].click();
      if (args.action==='close') upload=null;
      return {action:args.action,before,after:uploadState(),note:'Transition requested. Poll upload_status to verify processing/review.'};
    }
    if (action === 'rig_drag') {
      const modal=document.querySelector('.autorig-modal');
      if (!modal) throw new Error('No auto-rig dialog');
      const r=modal.getBoundingClientRect();
      for (const key of ['from_x','from_y','to_x','to_y']) if (typeof args[key]!=='number' || args[key]<0 || args[key]>1) throw new Error('Coordinates must be normalized within the rig dialog');
      const point=(x,y)=>({x:r.left+x*r.width,y:r.top+y*r.height});
      const a=point(args.from_x,args.from_y),b=point(args.to_x,args.to_y);
      const target=document.elementFromPoint(a.x,a.y);
      if (!target || !modal.contains(target) || target.closest('button,a,input,select')) throw new Error('Drag must start on the rig preview, not a form control');
      const send=(type,x,y,buttons)=>target.dispatchEvent(new MouseEvent(type,{bubbles:true,clientX:x,clientY:y,buttons,button:0,view:window}));
      send('mousedown',a.x,a.y,1);
      for(let i=1;i<=12;i++) send('mousemove',a.x+(b.x-a.x)*i/12,a.y+(b.y-a.y)*i/12,1);
      send('mouseup',b.x,b.y,0);
      return {dispatched:true,...uploadState(),note:'Synthetic drag dispatched, not proof marker was accepted. Inspect screenshot before advancing.'};
    }
    if (action === 'list') return { items: cards(), pagination: text(document.querySelector('.search-description')), route: location.hash };
    if (action === 'parameters') return parameters();
    if (action === 'upload_status') return uploadState();
    if (action === 'open_upload') {
      if (document.querySelector('.asset-download-modal')) throw new Error('Close the download dialog before opening upload.');
      if (!document.querySelector('.autorig-modal')) {
        const button = [...document.querySelectorAll('button')].find(el => /^upload character$/i.test(text(el)));
        if (!button || button.disabled) throw new Error('Upload Character button is unavailable.');
        button.click();
        await until(() => document.querySelector('.autorig-modal'), 'UPLOAD_DIALOG_TIMEOUT: inspect the tab.');
      }
      return { ...uploadState(), next_step: 'Use mixamo_upload_character for a specified local file, or choose a file in Chrome. Inspect rigging with status and screenshots; marker automation is experimental.' };
    }
    if (action === 'download') {
      if (document.querySelector('.autorig-modal')) throw new Error('Finish or close the character upload dialog first.');
      if(document.querySelector('.animation-settings')){
        await until(()=>animationReady(cards().find(x=>x.selected)?.name),'PREVIEW_LOADING: export was not submitted because the requested animation is not ready.');
      }
      const formats = { fbx_unity: 'fbx7_unity', fbx: 'fbx7_2019', fbx_ascii: 'fbx7_2019_ascii', 'fbx_7.4': 'fbx7_2014', 'fbx_6.1': 'fbx6', collada: 'dae_mixamo' };
      const reduction = { none: '0', uniform: '1', 'non-uniform': '2' };
      if (!Object.hasOwn(formats, args.format) || !Object.hasOwn(reduction, args.keyframe_reduction) || typeof args.skin !== 'boolean' || ![24,30,60].includes(args.fps)) throw new Error('Invalid download options.');
      if (!document.querySelector('.asset-download-modal')) {
        const button = [...document.querySelectorAll('.sidebar-header button')].find(el => /^download$/i.test(text(el)));
        if (!button || button.disabled) throw new Error('Download button is unavailable.');
        button.click();
        await until(() => document.querySelector('.asset-download-modal'), 'DOWNLOAD_DIALOG_TIMEOUT: inspect the tab.');
      }
      const modal = document.querySelector('.asset-download-modal');
      const selects = [...modal.querySelectorAll('select')];
      const values = [formats[args.format], String(args.skin), String(args.fps), reduction[args.keyframe_reduction]];
      if (selects.length !== 4) throw new Error('Download controls changed; no export submitted.');
      for (let i=0; i<values.length; i++) {
        const select = selects[i];
        if (![...select.options].some(option => option.value === values[i])) throw new Error('Requested download option is unavailable.');
        Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(select, values[i]);
        select.dispatchEvent(new Event('change', { bubbles: true }));
      }
      if (!selects.every((select,i) => select.value === values[i])) throw new Error('Download settings could not be verified.');
      const button = modal.querySelector('.modal-footer button.btn-primary');
      if (!button || button.disabled || !/^download$/i.test(text(button))) throw new Error('Download confirmation unavailable; no export submitted.');
      button.click();
      return { submitted: true, options: args, note: 'Export requested. The extension will capture the generated vendor export navigation and start a Chrome download. Poll the original request_id.' };
    }
    if (action === 'search') {
      if (typeof args.query !== 'string' || args.query.length > 120) throw new Error('Invalid search query');
      const query = args.query.trim();
      const current = new URLSearchParams(location.hash.split('?')[1] || '');
      if (current.get('query') === query && cards().length) return { query, items: cards(), route: location.hash };
      const before = signature();
      const params = new URLSearchParams({ page: '1', type: 'Motion,MotionPack', query });
      location.hash = `/?${params}`;
      await until(() => signature() !== before && (cards().length || /no results|no assets found/i.test(document.body.innerText)), 'SEARCH_TIMEOUT: no new result page observed; inspect the tab.');
      return { query, items: cards(), pagination: text(document.querySelector('.search-description')), route: location.hash };
    }
    if (action === 'select') {
      if (!/^\d{1,20}$/.test(args.animation_id || '')) throw new Error('Invalid animation ID');
      const element = [...document.querySelectorAll('.product-animation')].find(el => el.querySelector('img')?.getAttribute('src')?.includes(`/motions/${args.animation_id}/`));
      if (!element) throw new Error('Animation is not on the current result page; search/list first.');
      const name=cards().find(card=>card.id===args.animation_id).name;
      if(element.classList.contains('product-selected') && animationReady(name))return state();
      element.click();
      let stable=0;
      await until(() => {
        if(!cards().some(card=>card.id===args.animation_id&&card.selected)||!parameters().available||!animationReady(name)){stable=0;return false;}
        stable ||= Date.now();return Date.now()-stable>=600;
      }, 'SELECTION_TIMEOUT: the requested animation preview did not finish loading.');
      return state();
    }
    if (action === 'set_parameter') {
      if (!/^[a-z][a-z0-9_-]{0,79}$/i.test(args.name || '')) throw new Error('Invalid parameter name');
      const inputs = [...document.querySelectorAll('.animation-settings input[name]')].filter(el => el.name === args.name && el.type !== 'range');
      if (!inputs.length || inputs.length!==1 && !Number.isInteger(args.index)) throw new Error('Parameter missing or ambiguous; provide index for trim endpoints.');
      const input = inputs[args.index ?? 0];
      if (!input) throw new Error('Parameter index out of range');
      if (input.disabled) throw new Error('Parameter is disabled');
      if (input.type === 'checkbox') {
        if (typeof args.value !== 'boolean') throw new Error('Checkbox requires a boolean');
        if (input.checked !== args.value) input.click();
        await until(() => input.checked === args.value, 'Parameter value was not applied', 3000);
      } else {
        if (typeof args.value !== 'number' || !Number.isFinite(args.value)) throw new Error('Numeric parameter requires a finite number');
        if(args.name==='trim'){
          if(args.value<0||args.value>100)throw new Error('Trim must be between 0 and 100 percent');
          const index=args.index??0;
          if(index===0 && args.value>Number(inputs[1]?.value) || index===1 && args.value<Number(inputs[0]?.value))throw new Error('Trim start must not exceed trim end');
        }
        const min = input.getAttribute('min'), max = input.getAttribute('max');
        if (min !== null && args.value < Number(min) || max !== null && args.value > Number(max)) throw new Error('Value is outside the live control limits');
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
        setter.call(input, String(args.value));
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new Event('change', { bubbles: true }));
        input.dispatchEvent(new FocusEvent('blur', { bubbles: true }));
        await until(() => Number(input.value) === args.value, 'Parameter value was not applied', 3000);
      }
      return parameters();
    }
    throw new Error('Unsupported action');
  }
  chrome.runtime.onMessage.addListener((message, sender, respond) => {
    if (sender.id !== chrome.runtime.id || message.kind !== 'mixamo-mcp-command') return;
    execute(message.action, message.args).then(result => respond({ ok: true, result }), error => respond({ ok: false, error: error.message }));
    return true;
  });
})();
