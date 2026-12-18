import { getRequestHeaders, saveSettings, saveSettingsDebounced, is_send_press, main_api } from '/script.js';
import { extension_settings } from '/scripts/extensions.js';
import { oai_settings } from '/scripts/openai.js';
import { readSecretState } from '/scripts/secrets.js';

const KEY = 'api_key_custom', NS = 'xingxiaApiHub';
const $ = window.jQuery;
const root = document.createElement('section');
root.id = 'xingxia-api-hub';
root.innerHTML = `<details><summary>星匣 · API 预设 <small>V1.2.0</small></summary><div class="xx-panel"><div class="xx-update-head"><h3>我的 API 预设</h3><button data-a="updates">检查更新</button></div><label class="xx-switch-setting"><input type="checkbox" class="xx-update-toggle"> 启动时检查星匣更新</label><div class="xx-update-note" role="status" aria-live="polite"></div><label class="xx-switch-setting"><input type="checkbox" class="xx-floating-toggle"> 聊天页悬浮球</label><p>每个预设绑定独立密钥。仅支持自定义（兼容 OpenAI）。</p><div class="xx-actions"><button data-a="new">＋ 新增</button><button data-a="capture">保存当前连接</button><button data-a="refresh">刷新</button></div><input class="xx-search" placeholder="搜索名称、地址或模型" aria-label="搜索预设"><div class="xx-list"></div><div class="xx-editor" hidden><h4>编辑预设</h4><label>名称<input data-f="name" maxlength="100"></label><label>基础 URL（HTTPS）<input data-f="url" type="url" placeholder="https://example.com/v1"></label><label>模型<input data-f="model" placeholder="可手动填写"></label><label>已保存的密钥<select data-f="secret"></select></label><label>新密钥（填写后替代上述选择）<input data-f="key" type="password" autocomplete="off" spellcheck="false"></label><label>备注<textarea data-f="note" rows="2" maxlength="2000"></textarea></label><div class="xx-actions"><button data-a="save">保存预设</button><button data-a="cancel">取消</button></div><p>新增 Key 会写入酒馆原生密钥库。首次录入时请先停止生成。</p></div><div class="xx-actions xx-backup"><button data-a="export">加密备份</button><button data-a="import">导入备份</button><input type="file" accept=".json,application/json" hidden class="xx-file"></div><div class="xx-status" role="status" aria-live="polite">尚未检测连接。</div><p>密钥不写入插件设置；查看与完整备份遵循酒馆的密钥可见权限。测试生成可能消耗少量额度。</p></div></details>`;
const q = s => root.querySelector(s);
const f = n => q(`[data-f="${n}"]`);
const status = msg => { q('.xx-status').textContent = msg; for(const el of document.querySelectorAll('.xx-quick-status'))el.textContent=msg; };
const text = (tag, str, cls) => { const n = document.createElement(tag); n.textContent = str; if(cls)n.className=cls; return n; };
const id = () => globalThis.crypto.randomUUID ? crypto.randomUUID() : Array.from(crypto.getRandomValues(new Uint8Array(16)), x=>x.toString(16).padStart(2,'0')).join('');
let secrets = [], editing = null, busy = false;
let settings;
function cleanUrl(value) {
  let u; try {u = new URL(String(value).trim());} catch {throw Error('基础 URL 无效。');}
  if(u.protocol !== 'https:' || u.username || u.password || u.search || u.hash) throw Error('请填写不含账号、参数或片段的 HTTPS 基础 URL。');
  u.pathname = u.pathname.replace(/\/(?:chat\/completions|models)\/?$/, '').replace(/\/+$/, '');
  return u.href.replace(/\/$/,'');
}
function validate(p) {
  const name=String(p.name||'').trim(), model=String(p.model||'').trim();
  if(!name || name.length>100) throw Error('请输入 1–100 字的名称。');
  if(model.length>500) throw Error('模型名称过长。');
  return {name,url:cleanUrl(p.url),model,note:String(p.note||'').slice(0,2000),secretId:String(p.secretId||'')};
}
function assertIdle(){ if(is_send_press) throw Error('请先结束当前生成。'); }
async function post(path, body, timeout=25000){
  const ctrl = new AbortController(), timer=setTimeout(()=>ctrl.abort(),timeout);
  try {
    const r=await fetch(path,{method:'POST',headers:getRequestHeaders(),body:JSON.stringify(body),signal:ctrl.signal,cache:'no-store'});
    if(!r.ok) throw Error(`酒馆后台 HTTP ${r.status}${r.status===403?'（权限受限）':''}`);
    if(r.status===204) return {};
    return await r.json();
  } catch(e){if(e.name==='AbortError')throw Error('请求超时，请检查酒馆后台与网络。');throw e;}
  finally{clearTimeout(timer);}
}
async function refresh(){ const data=await post('/api/secrets/read',{}); if(!Object.hasOwn(data,KEY)) throw Error('此宿主未返回原生密钥列表。'); secrets=Array.isArray(data[KEY])?data[KEY]:[]; }
function persist(){saveSettingsDebounced();}
function keyExists(p){return secrets.some(s=>s.id===p.secretId);}
function active(p){return main_api==='openai'&&oai_settings.chat_completion_source==='custom'&&String(oai_settings.custom_url||'').replace(/\/+$/,'')===p.url&&oai_settings.custom_model===p.model&&secrets.some(s=>s.id===p.secretId&&s.active);}
function render(){
  const list=q('.xx-list');list.replaceChildren();const term=q('.xx-search').value.toLowerCase();
  const shown=settings.profiles.filter(p=>[p.name,p.url,p.model,p.note].join(' ').toLowerCase().includes(term));
  if(!shown.length)list.append(text('p','暂无匹配预设。点击新增或保存当前连接。'));
  for(const p of shown){
    const card=text('article','', 'xx-card'), title=text('h4',p.name);card.append(title,text('span',active(p)?'当前连接':keyExists(p)?'已绑定密钥':'需要绑定密钥','xx-tag'),text('div',p.url,'xx-url'),text('div',p.model||'未选择模型','xx-muted'));
    if(p.note)card.append(text('div',p.note,'xx-muted'));
    const buttons=text('div','','xx-actions');
    const more=document.createElement('details');more.className='xx-more';more.append(text('summary','更多操作'));const extra=text('div','','xx-actions');
    for(const [a,t] of [['apply','切换'],['edit','编辑'],['models','拉取模型'],['test','测试'],['view','查看 Key'],['delete','删除']]){const b=text('button',t);b.type='button';b.dataset.a=a;b.dataset.id=p.id;(['apply','edit'].includes(a)?buttons:extra).append(b);}
    more.append(extra);card.append(buttons,more);list.append(card);
  }
  renderQuick();
}
function openEditor(p={}){
  editing=p.id||null;for(const n of ['name','url','model','note'])f(n).value=p[n]||'';f('key').value='';f('key').type='password';
  const s=f('secret');s.replaceChildren(new Option('请选择已保存密钥',''));for(const k of secrets)s.append(new Option(k.label||'未命名密钥',k.id));s.value=p.secretId||'';
  q('.xx-editor').hidden=false; q('.xx-editor').scrollIntoView({block:'nearest'});
}
function closeEditor(){q('.xx-editor').hidden=true;f('key').value='';editing=null;}
async function storeSecret(value,label){
  assertIdle();await refresh();const previous=secrets.find(s=>s.active)?.id;
  // The native write operation activates the new key. Restore the original immediately.
  if(!previous && oai_settings.custom_url) throw Error('当前没有活动密钥。请先在原生 API 页面为当前地址保存密钥，再用星匣保存当前连接。');
  const data=await post('/api/secrets/write',{key:KEY,value,label:'星匣 · '+label});
  if(!data.id)throw Error('原生密钥保存未返回 ID。');
  try{if(previous)await post('/api/secrets/rotate',{key:KEY,id:previous});await refresh();if(previous&&!secrets.some(s=>s.id===previous&&s.active))throw Error('未能恢复原密钥。请在原生 API 页面检查当前密钥。');}
  finally{await readSecretState();}
  return data.id;
}
async function save(){
  const p=validate({name:f('name').value,url:f('url').value,model:f('model').value,note:f('note').value,secretId:f('secret').value});
  const newKey=f('key').value.trim();if(newKey){p.secretId=await storeSecret(newKey,p.name);f('key').value='';}
  await refresh();if(!keyExists(p))throw Error('请选择或输入一个有效的密钥。');
  if(editing){const i=settings.profiles.findIndex(x=>x.id===editing);if(i<0)throw Error('预设已不存在。');settings.profiles[i]={...p,id:editing};}
  else settings.profiles.push({...p,id:id()});
  persist();closeEditor();render();status('预设已保存。');
}
async function apply(p){
  assertIdle();await refresh();if(!keyExists(p))throw Error('密钥已丢失，请编辑并重新绑定。');if(!p.model)throw Error('请先拉取或填写模型。');
  const hasExtra=[oai_settings.custom_include_headers,oai_settings.custom_include_body,oai_settings.custom_exclude_body].some(v=>String(v||'').trim());
  if(hasExtra&&!confirm(`切换到 ${p.name}？\n${p.url}\n现有自定义附加参数将被清空，是否继续？`))return false;
  const fields=['#main_api','#chat_completion_source','#custom_api_url_text','#custom_model_id','#api_button_openai'];if(fields.some(s=>!document.querySelector(s)))throw Error('原生 API 控件不兼容。');
  // Set the destination synchronously before activating its key. No connection event is fired yet.
  const old={url:oai_settings.custom_url,model:oai_settings.custom_model,headers:oai_settings.custom_include_headers,include:oai_settings.custom_include_body,exclude:oai_settings.custom_exclude_body};
  const oldKey=secrets.find(s=>s.active)?.id;
  oai_settings.custom_url=p.url;oai_settings.custom_model=p.model;oai_settings.custom_include_headers='';oai_settings.custom_include_body='';oai_settings.custom_exclude_body='';
  try{await post('/api/secrets/rotate',{key:KEY,id:p.secretId});await refresh();if(!secrets.some(s=>s.id===p.secretId&&s.active))throw Error('密钥未成功激活。');await readSecretState();}
  catch(e){if(oldKey){try{await post('/api/secrets/rotate',{key:KEY,id:oldKey});}catch{throw Error('切换失败且无法恢复旧密钥，请检查原生 API 页面，暂勿发送消息。');}}Object.assign(oai_settings,{custom_url:old.url,custom_model:old.model,custom_include_headers:old.headers,custom_include_body:old.include,custom_exclude_body:old.exclude});throw e;}
  $('#connection_profiles').val('').trigger('change');
  $('#api_key_custom').val('').trigger('input');
  $('#custom_api_url_text').val(p.url).trigger('input');$('#custom_model_id').val(p.model).trigger('input');
  if($('#chat_completion_source').val()!=='custom')$('#chat_completion_source').val('custom').trigger('change');
  if($('#main_api').val()!=='openai')$('#main_api').val('openai').trigger('change');
  $('#api_button_openai').trigger('click');persist();render();status('已应用 '+p.name+'；酒馆正在连接，尚未验证网络。');return true;
}
async function modelIds(p){
  await refresh();
  if(!keyExists(p))throw Error('密钥未绑定。');
  const data=await post('/api/backends/chat-completions/status',{chat_completion_source:'custom',custom_url:p.url,secret_id:p.secretId,custom_include_headers:''});
  if(data.error||!Array.isArray(data.data))throw Error('模型接口未成功响应。请核对该预设的地址、密钥及酒馆后台网络。');
  const raw=data.data;
  const items=[...new Set(raw.map(x=>typeof x==='string'?x:x?.id).filter(x=>typeof x==='string'&&x.trim()).map(x=>x.trim()))].sort((a,b)=>a.localeCompare(b));
  return {items,received:raw.length};
}
async function models(p){
  const dlg=document.createElement('dialog');dlg.className='xx-dialog xx-model-dialog';
  const title=text('h3','选择模型'), detail=text('div','正在拉取模型…','xx-model-info');detail.setAttribute('role','status');detail.setAttribute('aria-live','polite');
  const search=document.createElement('input'),list=text('div','','xx-model-list'),manual=document.createElement('input'),actions=text('div','','xx-actions'),ok=text('button','保存模型'),retry=text('button','重新拉取'),cancel=text('button','关闭');
  search.placeholder='搜索模型';search.setAttribute('aria-label','搜索模型');search.autocomplete='off';manual.placeholder='选择列表中的模型，或手动输入完整 ID';manual.setAttribute('aria-label','选定模型 ID');manual.value=p.model||'';manual.autocomplete='off';manual.spellcheck=false;
  let items=[],received=0,loading=false,failed=false,closed=false;
  function fill(){
    const term=search.value.trim().toLowerCase(),shown=items.filter(x=>x.toLowerCase().includes(term));list.replaceChildren();
    if(loading){list.append(text('p','正在请求酒馆后台…','xx-model-empty'));return;}
    if(failed){list.append(text('p','拉取失败，请重试或手动输入模型。','xx-model-empty'));return;}
    detail.textContent=`后台返回 ${received} 条，识别 ${items.length} 个模型；当前显示 ${shown.length} 个。`;
    if(!shown.length){list.append(text('p',items.length?'没有匹配的模型。':'接口返回空列表，可手动输入。','xx-model-empty'));return;}
    const frag=document.createDocumentFragment();for(const item of shown){const row=text('button',item,'xx-model-row');row.type='button';row.setAttribute('aria-pressed',String(item===manual.value.trim()));row.onclick=()=>{manual.value=item;for(const el of list.querySelectorAll('.xx-model-row'))el.setAttribute('aria-pressed',String(el===row));};frag.append(row);}list.append(frag);
  }
  async function load(){
    if(loading||closed)return;loading=true;failed=false;items=[];received=0;retry.disabled=true;ok.disabled=true;detail.textContent='正在拉取模型…';fill();
    try{const result=await modelIds(p);if(closed)return;items=result.items;received=result.received;status(`后台返回 ${received} 条，识别 ${items.length} 个模型。`);}
    catch(e){if(closed)return;failed=true;detail.textContent=String(e.message||'模型拉取失败');status(detail.textContent);}
    finally{loading=false;if(!closed){retry.disabled=false;ok.disabled=false;fill();}}
  }
  search.oninput=fill;manual.oninput=()=>{for(const el of list.querySelectorAll('.xx-model-row'))el.setAttribute('aria-pressed',String(el.textContent===manual.value.trim()));};
  ok.onclick=()=>{const value=manual.value.trim();if(!value||value.length>500){detail.textContent='请输入有效的模型 ID（1–500 字符）。';return;}p.model=value;persist();render();status('模型已保存。点击切换连接使其生效。');dlg.close();};
  retry.onclick=()=>{void load();};cancel.onclick=()=>dlg.close();
  actions.append(ok,retry,cancel);dlg.append(title,detail,search,list,text('label','选定模型（也可手动输入）','xx-model-label'),manual,actions);document.body.append(dlg);dlg.addEventListener('close',()=>{closed=true;dlg.remove();},{once:true});
  dlg.showModal();cancel.focus({preventScroll:true});await load();
}
async function test(p){assertIdle();await refresh();if(!keyExists(p)||!p.model)throw Error('请先绑定密钥并填写模型。');if(!confirm(`向 ${p.name} 发送一条简短测试消息？可能消耗少量额度。`))return;const result=await post('/api/backends/chat-completions/generate',{chat_completion_source:'custom',custom_url:p.url,secret_id:p.secretId,model:p.model,messages:[{role:'user',content:'Reply with OK.'}],max_tokens:16,stream:false,custom_include_headers:'',custom_include_body:'',custom_exclude_body:''},45000);if(result.error||!result.choices?.length)throw Error('测试未返回有效回复。可能是模型、额度、鉴权或网络问题；请检查后台日志。');status('测试成功：收到模型回复（不写入聊天记录）。');}
async function readKey(p){await refresh();if(!keyExists(p))throw Error('密钥未绑定。');const r=await post('/api/secrets/find',{key:KEY,id:p.secretId});if(typeof r.value!=='string'||!r.value)throw Error('原生密钥不可读取。');return r.value;}
async function view(p){const value=await readKey(p);const dlg=document.createElement('dialog');dlg.className='xx-dialog';const input=document.createElement('input');input.readOnly=true;input.value=value;const copy=text('button','复制'),close=text('button','关闭');copy.onclick=async()=>{try{await navigator.clipboard.writeText(value);status('已复制密钥。');}catch{input.select();status('请长按选中文字复制。');}};close.onclick=()=>dlg.close();dlg.append(text('h3','密钥 · '+p.name),input,copy,close);dlg.addEventListener('close',()=>{input.value='';dlg.remove();},{once:true});document.body.append(dlg);dlg.showModal();}
const enc=new TextEncoder(),dec=new TextDecoder();
const b64=bytes=>btoa(Array.from(new Uint8Array(bytes),x=>String.fromCharCode(x)).join(''));
const un64=s=>Uint8Array.from(atob(s),x=>x.charCodeAt(0));
async function derive(password,salt){if(!crypto.subtle)throw Error('当前 WebView 不支持安全加密。');const base=await crypto.subtle.importKey('raw',enc.encode(password),'PBKDF2',false,['deriveKey']);return crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt,iterations:600000},base,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);}
async function backup(){if(!settings.profiles.length)throw Error('没有预设可备份。');const withKeys=confirm('是否备份完整密钥？确定：完整备份（要求原生允许查看）；取消：仅备份预设和本地密钥引用。');const pw=prompt('设置备份密码（至少 8 字符，妥善保存）');if(pw===null)return;if(pw.length<8)throw Error('备份密码至少 8 字符。');if(prompt('再次输入备份密码')!==pw)throw Error('两次密码不同。');const records=[];for(const p of settings.profiles){const row={...p};if(withKeys)row.key=await readKey(p);records.push(row);}const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12)),k=await derive(pw,salt);const ciphertext=await crypto.subtle.encrypt({name:'AES-GCM',iv},k,enc.encode(JSON.stringify(records)));const blob=new Blob([JSON.stringify({format:'xingxia-v1',salt:b64(salt),iv:b64(iv),data:b64(ciphertext)})],{type:'application/json'});const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='xingxia-backup.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);status('已生成加密备份文件。请确认系统保存成功。');}
async function restore(file){assertIdle();if(file.size>2000000)throw Error('备份文件过大。');const obj=JSON.parse(await file.text());if(obj.format!=='xingxia-v1')throw Error('不是星匣备份。');const pw=prompt('输入备份密码');if(pw===null)return;let records;try{const k=await derive(pw,un64(obj.salt));records=JSON.parse(dec.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:un64(obj.iv)},k,un64(obj.data))));}catch{throw Error('密码错误或备份已损坏。');}if(!Array.isArray(records)||records.length>500)throw Error('备份格式异常。');const validated=records.map(r=>({...validate(r),key:typeof r.key==='string'?r.key:''}));if(!confirm(`导入 ${validated.length} 条预设？仅追加，不覆盖旧预设。`))return;let count=0;for(const row of validated){const {key,...p}=row;if(key)p.secretId=await storeSecret(key,p.name);settings.profiles.push({...p,id:id()});persist();count++;}await refresh();render();status(`已导入 ${count} 条。若密钥未绑定，请编辑重新选择。`);}
async function run(fn){if(busy)return;busy=true;setBusy();try{await fn();}catch(e){status(String(e.message||'操作失败'));}finally{busy=false;setBusy();}}
function setBusy(){for(const el of document.querySelectorAll('#xingxia-api-hub button, .xx-quick button, .xx-quick select'))el.disabled=busy;}
root.addEventListener('click',e=>{const b=e.target.closest('button[data-a]');if(!b)return; e.preventDefault();run(async()=>{const a=b.dataset.a,p=settings.profiles.find(x=>x.id===b.dataset.id);if(a==='updates'){await checkForUpdates(true);}else if(a==='new'){await refresh();openEditor();}else if(a==='capture'){await refresh();if(main_api!=='openai'||oai_settings.chat_completion_source!=='custom')throw Error('请先选择原生自定义（兼容 OpenAI）。');openEditor({name:'当前连接',url:oai_settings.custom_url,model:oai_settings.custom_model,secretId:secrets.find(s=>s.active)?.id});}else if(a==='refresh'){await refresh();render();status('已刷新。');}else if(a==='save')await save();else if(a==='cancel')closeEditor();else if(a==='export')await backup();else if(a==='import')q('.xx-file').click();else if(p){if(a==='apply')await apply(p);else if(a==='models')await models(p);else if(a==='test')await test(p);else if(a==='view')await view(p);else if(a==='edit'){await refresh();openEditor(p);}else if(a==='delete'&&confirm('删除此预设？原生密钥不会被删除。')){settings.profiles=settings.profiles.filter(x=>x.id!==p.id);persist();render();}}});});
q('.xx-search').addEventListener('input',render);q('.xx-file').addEventListener('change',e=>{const file=e.target.files[0];e.target.value='';if(file)run(()=>restore(file));});

// V1.1 quick surfaces: only references to the existing profiles, no duplicated keys.
let inlineQuick=null, floatQuick=null, floatButton=null;
function btn(label,fn,cls=''){const b=text('button',label,cls);b.type='button';b.addEventListener('click',fn);return b;}
function showManager(){
  if(floatQuick)floatQuick.hidden=true;
  const drawer=root.closest('.drawer-content');
  if(drawer?.classList.contains('closedDrawer'))drawer.closest('.drawer')?.querySelector('.drawer-toggle')?.click();
  q('details').open=true;
  requestAnimationFrame(()=>root.scrollIntoView({block:'start',behavior:'smooth'}));
}
function createQuick(kind){
  const el=text('section','','xx-quick '+(kind==='float'?'xx-float-panel':'xx-inline-quick'));
  const header=text('div','','xx-quick-header');header.append(text('strong','星匣 · 快捷切换'));
  if(kind==='float')header.append(btn('关闭',()=>{el.hidden=true;}));
  const current=text('div','当前：尚未识别','xx-current');
  const list=text('div','','xx-quick-list');
  const tools=text('div','','xx-quick-tools');tools.append(btn('管理预设',showManager),btn('刷新',()=>run(async()=>{await refresh();render();status('已刷新预设。');})),btn('检查更新',()=>run(()=>checkForUpdates(true))));
  const msg=text('div','点击预设即可应用；连接结果以酒馆为准。','xx-quick-status');msg.setAttribute('role','status');msg.setAttribute('aria-live','polite');
  el.append(header,current,list,tools,msg);return el;
}
function renderQuick(){
  if(!settings)return;
  for(const el of [inlineQuick,floatQuick]){
    if(!el)continue;
    const current=settings.profiles.find(active);
    el.querySelector('.xx-current').textContent=current?'当前：'+current.name:'当前：未匹配已保存预设';
    const list=el.querySelector('.xx-quick-list');list.replaceChildren();
    if(!settings.profiles.length)list.append(text('p','暂无预设，请先添加或保存当前连接。'));
    for(const p of settings.profiles){
      const selected=active(p), b=btn('',()=>run(async()=>{
        status('正在切换 '+p.name+'…');
        const changed=await apply(p);if(changed===false){status('已取消切换。');return;}
        // Keep status visible so errors and unverified connection state are not hidden.
      }),'xx-quick-row');
      const body=text('span','','xx-quick-row-main');body.append(text('strong',p.name),text('small',p.model||'未填写模型'));
      b.append(body,text('span',selected?'当前':'切换','xx-quick-state'));b.setAttribute('aria-label',(selected?'重新连接 ':'切换到 ')+p.name);b.disabled=busy;list.append(b);
    }
  }
}
function getViewport(){return {w:document.documentElement.clientWidth||innerWidth,h:document.documentElement.clientHeight||innerHeight};}
function placeBall(y,side){
  if(!floatButton)return;
  const {w,h}=getViewport(), size=44, edge=8;
  const top=Math.max(64,Math.min(Math.max(64,h-size-84),y));
  const left=side==='left'?edge:Math.max(edge,w-size-edge);
  floatButton.style.left=left+'px';floatButton.style.top=top+'px';
  if(floatQuick){floatQuick.style.left=side==='left'?'8px':'auto';floatQuick.style.right=side==='left'?'auto':'8px';floatQuick.style.bottom='88px';}
  return {top,side:side==='left'?'left':'right'};
}
function refreshBall(){
  if(!floatButton)return;
  const pos=settings.quickPosition||{};const {h}=getViewport();
  placeBall(Number.isFinite(pos.top)?pos.top:Math.round(h*.58),pos.side==='left'?'left':'right');
  floatButton.hidden=settings.floatingEnabled===false;if(floatButton.hidden&&floatQuick)floatQuick.hidden=true;
}
function installQuick(){
  const anchor=document.querySelector('#main-API-selector-block');
  inlineQuick=createQuick('inline');
  if(anchor)anchor.before(inlineQuick);else{const target=document.querySelector('#rm_api_block');if(target)target.prepend(inlineQuick);else inlineQuick=null;}
  floatQuick=createQuick('float');floatQuick.hidden=true;document.body.append(floatQuick);
  floatButton=btn('',()=>{},'xx-floating-ball');floatButton.setAttribute('aria-label','星匣快捷切换');floatButton.title='星匣快捷切换（可拖动）';
  const icon=document.createElement('span');icon.className='fa-solid fa-plug';icon.setAttribute('aria-hidden','true');floatButton.append(icon);document.body.append(floatButton);
  let drag=null,suppressClick=false;
  floatButton.addEventListener('pointerdown',e=>{if(!e.isPrimary||e.button!==0)return;const r=floatButton.getBoundingClientRect();drag={id:e.pointerId,x:e.clientX,y:e.clientY,left:r.left,top:r.top,moved:false};floatButton.setPointerCapture?.(e.pointerId);});
  floatButton.addEventListener('pointermove',e=>{if(!drag||drag.id!==e.pointerId)return;const dx=e.clientX-drag.x,dy=e.clientY-drag.y;if(Math.hypot(dx,dy)>6)drag.moved=true;if(!drag.moved)return;floatQuick.hidden=true;const {w,h}=getViewport();floatButton.style.left=Math.max(0,Math.min(w-44,drag.left+dx))+'px';floatButton.style.top=Math.max(0,Math.min(h-44,drag.top+dy))+'px';});
  const finish=e=>{if(!drag||drag.id!==e.pointerId)return;const moved=drag.moved;drag=null;if(moved){const r=floatButton.getBoundingClientRect();settings.quickPosition=placeBall(r.top,r.left+22<getViewport().w/2?'left':'right');persist();suppressClick=true;setTimeout(()=>{suppressClick=false;},350);}};
  floatButton.addEventListener('pointerup',finish);floatButton.addEventListener('pointercancel',finish);
  floatButton.addEventListener('click',()=>{if(suppressClick)return;floatQuick.hidden=!floatQuick.hidden;if(!floatQuick.hidden){renderQuick();run(async()=>{await refresh();render();});}});
  document.addEventListener('pointerdown',e=>{if(!floatQuick.hidden&&!floatQuick.contains(e.target)&&!floatButton.contains(e.target))floatQuick.hidden=true;});
  window.addEventListener('resize',refreshBall);
  q('.xx-floating-toggle').checked=settings.floatingEnabled!==false;
  q('.xx-floating-toggle').addEventListener('change',e=>{settings.floatingEnabled=e.target.checked;persist();refreshBall();});
  // Update the displayed selection after native changes, without triggering API calls on load.
  for(const sel of ['#main_api','#chat_completion_source','#custom_api_url_text','#custom_model_id','#connection_profiles']){
    const field=document.querySelector(sel);if(field)$(field).on('change.xingxiaQuick input.xingxiaQuick',()=>{setTimeout(renderQuick,0);});
  }
  refreshBall();renderQuick();
}


// V1.2.0: check only this installed extension, using the host's own Git remote.
const XX_VERSION='1.2.0';
let updateDialog=null, updating=false;
function updateNote(message){const el=q('.xx-update-note');if(el)el.textContent=message;}
async function getUpdateTarget(){
  const path=new URL(import.meta.url).pathname;
  const match=path.match(/\/scripts\/extensions\/third-party\/([A-Za-z0-9][A-Za-z0-9._-]{0,127})\/index\.js$/);
  if(!match)throw Error('无法识别本扩展的安装目录，请使用酒馆的管理扩展程序更新。');
  const extensionName=match[1];
  const r=await fetch('/api/extensions/discover',{headers:getRequestHeaders(),cache:'no-store'});
  if(!r.ok)throw Error('无法读取扩展安装信息（HTTP '+r.status+'）。');
  const items=await r.json();
  if(!Array.isArray(items))throw Error('宿主的扩展列表格式不兼容。');
  const own=items.find(x=>x.name==='third-party/'+extensionName&&['local','global'].includes(x.type));
  if(!own)throw Error('未发现星匣的 Git 安装记录，请在酒馆管理扩展程序中更新。');
  return {extensionName,global:own.type==='global'};
}
async function readUpdateState(target){
  const state=await post('/api/extensions/version',target,45000);
  if(typeof state.isUpToDate!=='boolean')throw Error('宿主未返回有效的更新状态，请使用酒馆管理扩展程序。');
  return state;
}
function updateBlocked(){
  if(is_send_press) return '请先结束当前生成，再更新。';
  if(!q('.xx-editor').hidden) return '请先保存或取消正在编辑的预设。';
  if(document.querySelector('#send_textarea')?.value?.trim()) return '输入框还有未发送文字，请先保存草稿、发送或清空。';
  return '';
}
function showUpdateDialog(target,state){
  if(updateDialog?.open)return;
  const dialog=document.createElement('dialog');dialog.className='xx-dialog xx-update-dialog';
  const head=text('h3','星匣 · 发现更新');
  const description=text('p','当前版本 V'+XX_VERSION+'。已安装的 Git 仓库有新提交。更新仅涉及星匣插件；不会删除已保存的预设或密钥。');
  const remote=text('p','','xx-update-remote');
  // Do not display credentials embedded in a Git URL.
  if(typeof state.remoteUrl==='string') {try {const u=new URL(state.remoteUrl);if(u.protocol==='https:'||u.protocol==='http:')remote.textContent='来源：'+u.hostname+u.pathname;}catch{}}
  const msg=text('p','点击更新后，成功时自动刷新酒馆页面。','xx-update-message');msg.setAttribute('role','status');msg.setAttribute('aria-live','polite');
  const actions=text('div','','xx-actions');
  const later=btn('稍后',()=>dialog.close());
  let refreshOnly=false;
  const update=btn('立即更新',async()=>{
    if(updating||busy)return;
    const blocked=updateBlocked();if(blocked){msg.textContent=blocked;return;}
    updating=true;busy=true;setBusy();update.disabled=true;later.disabled=true;
    let installed=false;
    try{
      if(!refreshOnly){
        msg.textContent='正在保存酒馆设置…';await saveSettings();
        if(updateBlocked())throw Error(updateBlocked());
        msg.textContent='正在从原 Git 仓库更新星匣…';
        const result=await post('/api/extensions/update',target,120000);
        if(result?.error||result?.success===false)throw Error('酒馆返回更新失败。请在管理扩展程序中查看。');
        installed=true;refreshOnly=true;
        msg.textContent='正在确认更新结果…';
        const after=await readUpdateState(target);
        if(!after.isUpToDate){refreshOnly=false;installed=false;throw Error('后台仍显示有更新，请稍后重试。');}
      }
      const reason=updateBlocked();if(reason){msg.textContent='更新已完成。'+reason;update.textContent='刷新界面';return;}
      await saveSettings();
      const second=updateBlocked();if(second){msg.textContent='更新已完成。'+second;update.textContent='刷新界面';return;}
      msg.textContent='更新完成，正在刷新界面…';location.reload();
    }catch(e){
      if(installed){refreshOnly=false;msg.textContent='更新请求已完成，但无法确认新版：'+String(e.message||e)+'。请在管理扩展程序中检查后刷新。';}
      else msg.textContent='更新失败：'+String(e.message||e)+'。请检查网络或使用管理扩展程序更新。';
      update.textContent=refreshOnly?'刷新界面':'重试更新';
    }finally{updating=false;busy=false;setBusy();update.disabled=false;later.disabled=false;}
  },'xx-update-primary');
  actions.append(update,later);dialog.append(head,description,remote,msg,actions);document.body.append(dialog);updateDialog=dialog;
  dialog.addEventListener('cancel',e=>{if(updating)e.preventDefault();});
  dialog.addEventListener('close',()=>{dialog.remove();if(updateDialog===dialog)updateDialog=null;});
  dialog.showModal();
}
async function checkForUpdates(manual=false){
  if(updating||updateDialog?.open)return;
  if(!manual&&(busy||document.querySelector('dialog[open]')||updateBlocked()))return;
  updateNote('正在检查星匣更新…');
  if(manual)status('正在检查星匣更新…');
  try{
    const target=await getUpdateTarget(),state=await readUpdateState(target);
    if(state.isUpToDate){updateNote('V'+XX_VERSION+' · Git 仓库已是最新。');if(manual)status('星匣已是最新提交。');return;}
    updateNote('发现新提交，点击检查更新查看。');if(manual)status('发现星匣更新。');
    if(manual||(!busy&&!document.querySelector('dialog[open]')&&!updateBlocked()))showUpdateDialog(target,state);
  }catch(e){const message='检查更新失败：'+String(e.message||e);updateNote(message);if(manual)status(message);}
}
function installUpdater(){
  const toggle=q('.xx-update-toggle');toggle.checked=settings.checkUpdates!==false;
  toggle.addEventListener('change',()=>{settings.checkUpdates=toggle.checked;persist();});
  if(toggle.checked)setTimeout(()=>{if(settings.checkUpdates!==false)void checkForUpdates(false);},2500);
}

$(async()=>{if(document.getElementById(root.id))return;settings=extension_settings[NS]??={profiles:[]};if(!Array.isArray(settings.profiles))settings.profiles=[];const mount=document.querySelector('#extensions_settings2')||document.querySelector('#extensions_settings');if(!mount){console.warn('星匣：未找到扩展设置容器');return;}mount.append(root);installQuick();installUpdater();render();try{await refresh();render();}catch(e){status(e.message);}});
