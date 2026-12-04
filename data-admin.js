(() => {
  'use strict';
  const FILES = [
    {file:'apps.json',label:'Ứng dụng'},
    {file:'file-le.json',label:'File lẻ'},
    {file:'ipa.json',label:'IPA'},
    {file:'keys.json',label:'Key'},
    {file:'modpacks.json',label:'Mod Pack'},
    {file:'mods.json',label:'Mod / Menu'},
    {file:'resources.json',label:'Tài nguyên'}
  ];
  const $ = id => document.getElementById(id);
  const state = {config:null, files:{}, shas:{}, current:'apps.json', selected:-1, dirty:false, modified:new Set(), ads:[], adsSha:'', adsLoaded:false, adsDirty:false, busy:false};
  const safe = value => value == null ? '' : String(value);
  const clone = value => JSON.parse(JSON.stringify(value));
  const setNotice = (message,kind='') => { const n=$('notice');n.textContent=message;n.className='notice '+kind;n.hidden=false; };
  const setState = (message,kind='') => { $('connectionState').textContent=message;$('connectionState').className='state '+kind; };
  const fileMeta = file => FILES.find(x=>x.file===file) || {file,label:file};
  const currentData = () => state.files[state.current] || [];
  const utf8B64 = value => { const bytes=new TextEncoder().encode(value);let binary='';for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(binary); };
  const b64Utf8 = value => { const binary=atob(value.replace(/\s/g,''));const bytes=new Uint8Array(binary.length);for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);return new TextDecoder().decode(bytes); };
  function getConfig(){
    const owner=$('owner').value.trim(),repo=$('repo').value.trim(),branch=$('branch').value.trim(),token=$('token').value.trim();
    if(!/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37})$/.test(owner))throw Error('GitHub username không hợp lệ.');
    if(!/^[A-Za-z0-9_.-]{1,100}$/.test(repo))throw Error('Tên repository không hợp lệ.');
    if(!branch || branch.length>150 || /[\s?#[\]\\]/.test(branch))throw Error('Tên branch không hợp lệ.');
    if(!token)throw Error('Bạn cần nhập GitHub fine-grained token.');
    return {owner,repo,branch,token};
  }
  async function api(method,path,body){
    const c=state.config;
    const url='https://api.github.com/repos/'+encodeURIComponent(c.owner)+'/'+encodeURIComponent(c.repo)+'/'+path;
    let response;
    try{response=await fetch(url,{method,headers:{Accept:'application/vnd.github+json',Authorization:'Bearer '+c.token,'X-GitHub-Api-Version':'2022-11-28',...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{}),cache:'no-store'});}
    catch(e){throw Error('Không kết nối được GitHub API. Kiểm tra mạng hoặc trình duyệt. '+e.message);}
    const result=await response.json().catch(()=>({}));
    if(!response.ok){
      const hint=response.status===401?' Token không hợp lệ hoặc đã hết hạn.':response.status===403?' Kiểm tra quyền Contents: Read and write hoặc giới hạn API.':response.status===404?' Không tìm thấy repository/file/branch; kiểm tra owner, repo và branch.':response.status===409?' Dữ liệu trên GitHub đã thay đổi hoặc có xung đột. Hãy tải lại dữ liệu.':'';
      throw Error('GitHub HTTP '+response.status+': '+(result.message||'Lỗi không xác định')+hint);
    }
    return result;
  }
  async function loadOne(file){
    const path='contents/data/'+file+'?ref='+encodeURIComponent(state.config.branch);
    const result=await api('GET',path);
    if(!result.content)throw Error('Không đọc được nội dung data/'+file+'.');
    const parsed=JSON.parse(b64Utf8(result.content));
    if(!Array.isArray(parsed))throw Error('data/'+file+' không có cấu trúc mảng JSON. Dừng để tránh ghi sai định dạng.');
    state.files[file]=parsed;state.shas[file]=result.sha;
  }
  function renderAds(){
    const list=$('adLinksList');list.replaceChildren();
    $('adsCount').textContent=state.ads.length+' link quảng cáo';
    $('adsState').textContent=state.adsLoaded?'Đã tải danh sách quảng cáo':'Chưa tải quảng cáo';
    $('adsState').className='state '+(state.adsLoaded?'ok':'');
    $('adsDirtyState').textContent=state.adsDirty?'Có thay đổi chưa lưu':'Chưa có thay đổi';
    $('adsDirtyState').style.color=state.adsDirty?'#ffcf83':'';
    $('addAdBtn').disabled=!state.adsLoaded||state.busy;
    $('saveAdsBtn').disabled=!state.adsLoaded||!state.adsDirty||state.busy;
    if(!state.adsLoaded){const empty=document.createElement('div');empty.className='empty';empty.textContent='Hãy kết nối GitHub để tải danh sách link quảng cáo.';list.appendChild(empty);return;}
    if(!state.ads.length){const empty=document.createElement('div');empty.className='empty';empty.textContent='Chưa có link quảng cáo. Nhấn “Thêm link quảng cáo” để tạo mới.';list.appendChild(empty);return;}
    state.ads.forEach((url,index)=>{
      const row=document.createElement('div');row.className='ad-link-row';
      const number=document.createElement('span');number.className='ad-link-index';number.textContent=String(index+1).padStart(2,'0');
      const fields=document.createElement('div');fields.className='ad-link-fields';
      const label=document.createElement('label');label.textContent='URL quảng cáo '+(index+1);
      const input=document.createElement('input');input.type='url';input.inputMode='url';input.autocomplete='off';input.spellcheck=false;input.placeholder='https://...';input.value=url;input.setAttribute('aria-label','URL quảng cáo '+(index+1));
      input.addEventListener('input',()=>{state.ads[index]=input.value.trim();state.adsDirty=true;number.textContent=String(index+1).padStart(2,'0');$('adsDirtyState').textContent='Có thay đổi chưa lưu';$('adsDirtyState').style.color='#ffcf83';$('saveAdsBtn').disabled=state.busy;});
      fields.append(label,input);
      const remove=document.createElement('button');remove.type='button';remove.className='ad-link-remove';remove.textContent='Xóa';remove.disabled=state.busy;remove.addEventListener('click',()=>{if(!confirm('Xóa link quảng cáo số '+(index+1)+' khỏi danh sách?'))return;state.ads.splice(index,1);state.adsDirty=true;renderAds();});
      row.append(number,fields,remove);list.appendChild(row);
    });
  }
  async function loadAds(){
    const result=await api('GET','contents/tiktok_ads/config.js?ref='+encodeURIComponent(state.config.branch));
    if(!result.content)throw Error('Không đọc được tiktok_ads/config.js.');
    const source=b64Utf8(result.content);
    const match=source.match(/window\.TIKTOK_AD_LINKS\s*=\s*\[([\s\S]*?)\]\s*;/);
    if(!match)throw Error('Không tìm thấy danh sách window.TIKTOK_AD_LINKS trong tiktok_ads/config.js.');
    const urls=[...match[1].matchAll(/"((?:\\.|[^"\\])*)"/g)].map(item=>JSON.parse('"'+item[1]+'"'));
    if(urls.some(url=>typeof url!=='string'))throw Error('Danh sách quảng cáo có dữ liệu không hợp lệ.');
    state.ads=urls;state.adsSha=result.sha;state.adsLoaded=true;state.adsDirty=false;renderAds();
  }
  function addAd(){
    if(!state.adsLoaded)return;state.ads.push('');state.adsDirty=true;renderAds();
    const inputs=$('adLinksList').querySelectorAll('input');inputs[inputs.length-1]?.focus();
  }
  async function saveAds(){
    if(state.busy||!state.adsLoaded||!state.adsDirty)return;
    const urls=state.ads.map(url=>String(url||'').trim());
    for(const [index,url] of urls.entries()){if(!url){setNotice('Link quảng cáo số '+(index+1)+' đang để trống. Hãy nhập URL hoặc nhấn Xóa dòng đó.','error');return;}if(!/^https?:\/\//i.test(url)){setNotice('Link quảng cáo không hợp lệ ở dòng '+(index+1)+': '+url+' (chỉ chấp nhận http:// hoặc https://).','error');return;}}
    if(new Set(urls).size!==urls.length){setNotice('Danh sách đang có link bị trùng. Hãy xóa link trùng trước khi lưu.','error');return;}
    if(!confirm('Lưu '+urls.length+' link quảng cáo vào tiktok_ads/config.js trên GitHub?'))return;
    setBusy(true);
    try{
      const remote=await api('GET','contents/tiktok_ads/config.js?ref='+encodeURIComponent(state.config.branch));
      if(remote.sha!==state.adsSha)throw Error('File quảng cáo trên GitHub đã thay đổi sau lần tải. Hãy nhấn “Kiểm tra kết nối & tải dữ liệu” để tải lại trước khi lưu.');
      const content='// Danh sách link quảng cáo TikTok - chỉnh sửa tại data-admin.html\nwindow.TIKTOK_AD_LINKS = '+JSON.stringify(urls,null,2)+';\n';
      const result=await api('PUT','contents/tiktok_ads/config.js',{message:'Admin: cập nhật '+urls.length+' link quảng cáo TikTok',content:utf8B64(content),sha:remote.sha,branch:state.config.branch});
      state.ads=urls;state.adsSha=result.content?.sha||'';if(!state.adsSha){const refreshed=await api('GET','contents/tiktok_ads/config.js?ref='+encodeURIComponent(state.config.branch));state.adsSha=refreshed.sha;}
      state.adsDirty=false;renderAds();setNotice('Đã lưu '+urls.length+' link quảng cáo vào tiktok_ads/config.js trên GitHub. GitHub Pages có thể cần 1–3 phút để cập nhật.','success');setState('Đã lưu quảng cáo','ok');
    }catch(e){setNotice('Không thể lưu link quảng cáo: '+e.message,'error');}
    finally{setBusy(false);renderAds();}
  }
  async function connect(){
    if(state.busy)return;
    if((state.modified.size||state.dirty||state.adsDirty)&&!confirm('Tải lại sẽ bỏ các thay đổi chưa lưu trên trang này, bao gồm link quảng cáo. Bạn có muốn tiếp tục?'))return;
    try{state.config=getConfig();}catch(e){setNotice(e.message,'error');return;}
    setBusy(true);setState('Đang kết nối...');
    try{
      await api('GET','branches/'+encodeURIComponent(state.config.branch));
      for(const item of FILES)await loadOne(item.file);
      await loadAds();
      state.modified.clear();state.dirty=false;renderAll();setState('Đã kết nối · '+state.config.owner+'/'+state.config.repo,'ok');
      setNotice('Đã tải 7 file JSON và '+state.ads.length+' link quảng cáo từ GitHub. Bạn có thể chỉnh sửa ngay trên trang admin này.','success');
    }catch(e){setState('Kết nối thất bại','error');setNotice(e.message,'error');}
    finally{setBusy(false);}
  }
  function setBusy(on){state.busy=on;['connectBtn','saveGithubBtn','addRecordBtn','applyRecordBtn','deleteRecordBtn','importBtn','exportBtn','addAdBtn','saveAdsBtn'].forEach(id=>{const el=$(id);if(el)el.disabled=on || (id==='saveGithubBtn'&&!state.dirty) || (id==='addAdBtn'&&!state.adsLoaded) || (id==='saveAdsBtn'&&(!state.adsLoaded||!state.adsDirty));});}
  function updateStats(){
    const total=FILES.reduce((sum,item)=>sum+(state.files[item.file]||[]).length,0);
    $('totalRecords').textContent=String(total);
    $('currentFile').textContent='data/'+state.current+' · '+(state.files[state.current]||[]).length+' bản ghi';
    document.querySelectorAll('.file-choice').forEach(button=>{
      const file=button.dataset.file;button.classList.toggle('active',file===state.current);
      const count=(state.files[file]||[]).length;button.querySelector('em').textContent=state.files[file]?String(count):'—';
    });
  }
  function renderAll(){updateStats();renderFile();}
  function renderFile(){
    const meta=fileMeta(state.current);const records=currentData();
    $('currentTitle').textContent=meta.label;$('currentFile').textContent='data/'+state.current+' · '+records.length+' bản ghi';
    $('searchRecords').value='';state.selected=records.length?0:-1;state.dirty=false;renderRecords();renderForm();updateDirty();
  }
  function primaryText(record){return safe(record.name||record.title||record.id||'(Chưa đặt tên)');}
  function imageValue(record){return safe(record.image||record.icon||record.banner||'');}
  function renderRecords(){
    const list=$('recordList');list.replaceChildren();const query=$('searchRecords').value.trim().toLocaleLowerCase('vi');
    const records=currentData();let shown=0;
    records.forEach((record,index)=>{
      const name=primaryText(record);if(query&&!name.toLocaleLowerCase('vi').includes(query))return;
      shown++;const button=document.createElement('button');button.type='button';button.className='record-item'+(index===state.selected?' active':'');
      const image=imageValue(record);
      if(image){const img=document.createElement('img');img.className='record-thumb';img.loading='lazy';img.alt='';img.src=image;img.onerror=()=>{img.style.visibility='hidden';};button.appendChild(img);}else{const thumb=document.createElement('span');thumb.className='record-thumb';thumb.textContent='▤';thumb.style.display='grid';thumb.style.placeItems='center';button.appendChild(thumb);}
      const copy=document.createElement('span');copy.className='record-name';copy.textContent=name;
      const small=document.createElement('small');small.textContent='#'+(index+1)+' · '+Object.keys(record).length+' trường';copy.appendChild(small);button.appendChild(copy);
      button.addEventListener('click',()=>{if(state.dirty&&!confirm('Bạn chưa áp dụng chỉnh sửa. Bỏ thay đổi đang nhập?'))return;state.selected=index;state.dirty=false;updateDirty();renderRecords();renderForm();});list.appendChild(button);
    });
    if(!shown){const empty=document.createElement('div');empty.className='empty';empty.textContent=records.length?'Không tìm thấy bản ghi phù hợp.':'Danh mục đang trống. Nhấn “Thêm mục” để tạo bản ghi.';list.appendChild(empty);}
  }
  function fieldType(value,key){
    if(Array.isArray(value))return 'array';if(value&&typeof value==='object')return 'object';if(typeof value==='number')return 'number';if(typeof value==='boolean')return 'boolean';
    if(/desc|description|version|badge|tag/i.test(key))return 'textarea';
    return 'text';
  }
  function schemaFor(records,record){
    const keys=[];records.forEach(r=>Object.keys(r||{}).forEach(k=>{if(!keys.includes(k))keys.push(k);}));Object.keys(record||{}).forEach(k=>{if(!keys.includes(k))keys.push(k);});
    const first=records[0]||{};return keys.map(key=>({key,value:Object.prototype.hasOwnProperty.call(record,key)?record[key]:first[key],exists:Object.prototype.hasOwnProperty.call(record,key)}));
  }
  function createField(key,value,exists=true){
    const wrapper=document.createElement('label');wrapper.className='field';
    const label=document.createElement('span');label.innerHTML='';label.append(document.createTextNode(key+' '));const code=document.createElement('code');code.textContent=key;label.replaceChildren(code);wrapper.appendChild(label);
    const type=fieldType(value,key);let control;
    if(type==='textarea'||type==='array'||type==='object'){
      control=document.createElement('textarea');control.spellcheck=false;
      control.value=type==='array'||type==='object'?JSON.stringify(value??(type==='array'?[]:{}),null,2):safe(value);
      if(type==='array'||type==='object')control.dataset.jsonType=type;
    }else if(type==='boolean'){
      control=document.createElement('select');[['true','Bật / true'],['false','Tắt / false']].forEach(([v,t])=>{const o=document.createElement('option');o.value=v;o.textContent=t;control.appendChild(o);});control.value=value?'true':'false';
    }else{
      control=document.createElement('input');control.type=type==='number'?'number':'text';control.value=safe(value);control.autocomplete='off';control.spellcheck=false;
      if(/link|url|image|icon|banner/i.test(key)){control.inputMode='url';}
    }
    control.dataset.key=key;control.dataset.exists=exists?'true':'false';control.addEventListener('input',markDirty);control.addEventListener('change',markDirty);wrapper.appendChild(control);
    if(/image|icon|banner/i.test(key)&&typeof value==='string'){
      const preview=document.createElement('div');preview.className='preview';const img=document.createElement('img');img.alt='Xem trước';img.src=value;img.onerror=()=>{img.style.display='none';};const text=document.createElement('span');text.textContent='Xem trước ảnh (nếu đường dẫn hợp lệ)';preview.append(img,text);wrapper.appendChild(preview);
    }
    if(type==='array'||type==='object'){const hint=document.createElement('small');hint.className='hint';hint.textContent='Nhập JSON hợp lệ. Ví dụ mảng nền tảng: ["android", "ios"]';wrapper.appendChild(hint);}
    return wrapper;
  }
  function renderForm(){
    const area=$('recordForm');area.replaceChildren();const records=currentData();const record=records[state.selected];
    $('deleteRecordBtn').disabled=!record;$('applyRecordBtn').disabled=!record||state.busy;
    if(!record){$('formTitle').textContent='Chưa chọn bản ghi';const empty=document.createElement('div');empty.className='empty';empty.textContent='Chọn một bản ghi hoặc nhấn “Thêm mục” để tạo mới.';area.appendChild(empty);return;}
    $('formTitle').textContent=primaryText(record);
    schemaFor(records,record).forEach(({key,value,exists})=>{
      const field=createField(key,value,exists);if(/desc|description|link|image|banner|preview/i.test(key))field.classList.add('full');area.appendChild(field);
    });
  }
  function markDirty(){state.dirty=true;updateDirty();}
  function updateDirty(){
    $('dirtyState').textContent=state.dirty?'Có thay đổi chưa áp dụng':'Chưa có thay đổi';$('dirtyState').style.color=state.dirty?'#ffcf83':'';
    $('applyRecordBtn').disabled=!currentData()[state.selected]||state.busy;
    $('saveGithubBtn').disabled=!state.config||!state.files[state.current]||!state.modified.has(state.current)||state.busy||state.dirty;
  }
  function readForm(){
    const current=currentData()[state.selected];if(!current)throw Error('Chưa chọn bản ghi.');
    const next=clone(current);
    document.querySelectorAll('#recordForm [data-key]').forEach(control=>{
      const key=control.dataset.key;const type=control.dataset.jsonType;
      if(control.dataset.exists==='false' && !control.value.trim())return;
      if(type){let parsed;try{parsed=JSON.parse(control.value);}catch(_){throw Error('Trường '+key+' phải là JSON hợp lệ.');}
        if(type==='array'&&!Array.isArray(parsed))throw Error('Trường '+key+' phải là một mảng JSON.');
        if(type==='object'&&(!parsed||Array.isArray(parsed)||typeof parsed!=='object'))throw Error('Trường '+key+' phải là một đối tượng JSON.');next[key]=parsed;
      }else if(control.tagName==='SELECT')next[key]=control.value==='true';
      else if(control.type==='number')next[key]=control.value===''?0:Number(control.value);
      else next[key]=control.value.trim();
    });
    return next;
  }
  function applyRecord(){
    try{const next=readForm();state.files[state.current][state.selected]=next;state.modified.add(state.current);state.dirty=false;renderRecords();renderForm();updateStats();updateDirty();setNotice('Đã áp dụng thay đổi vào bản nháp trên trang. Nhấn “Lưu file này lên GitHub” để công khai.','success');}
    catch(e){setNotice(e.message,'error');}
  }
  function templateRecord(){
    const first=currentData()[0];if(!first)return {name:'Mục mới',link:''};
    const result=clone(first);for(const [key,value] of Object.entries(result)){
      if(Array.isArray(value))result[key]=[];else if(typeof value==='number')result[key]=0;else if(typeof value==='boolean')result[key]=false;else if(value&&typeof value==='object')result[key]={};else result[key]='';
    }
    if(Object.prototype.hasOwnProperty.call(result,'name'))result.name='Mục mới';return result;
  }
  function addRecord(){
    if(!state.files[state.current]){setNotice('Hãy kết nối GitHub và tải dữ liệu trước.','error');return;}
    if(state.dirty&&!confirm('Bỏ phần chỉnh sửa chưa áp dụng để tạo mục mới?'))return;
    const record=templateRecord();state.files[state.current].unshift(record);state.modified.add(state.current);state.selected=0;state.dirty=false;updateStats();renderRecords();renderForm();updateDirty();setNotice('Đã tạo bản nháp mới ở đầu danh sách. Điền thông tin rồi nhấn “Áp dụng chỉnh sửa”, sau đó lưu lên GitHub.','success');
  }
  function deleteRecord(){
    if(state.selected<0)return;const record=currentData()[state.selected];if(!confirm('Xóa mục “'+primaryText(record)+'” khỏi '+state.current+'?'))return;
    currentData().splice(state.selected,1);state.modified.add(state.current);state.selected=Math.min(state.selected,currentData().length-1);state.dirty=false;updateStats();renderRecords();renderForm();updateDirty();setNotice('Đã xóa khỏi bản nháp. Nhấn lưu GitHub để áp dụng trên website.','success');
  }
  async function saveCurrent(){
    if(state.busy)return;if(state.dirty){setNotice('Bạn còn thay đổi trong biểu mẫu chưa áp dụng. Hãy nhấn “Áp dụng chỉnh sửa” trước.','error');return;}
    if(!state.modified.has(state.current)){setNotice('Danh mục này chưa có thay đổi cần lưu.','error');return;}
    if(!state.config){setNotice('Hãy kết nối GitHub trước.','error');return;}
    const records=currentData();if(!Array.isArray(records)){setNotice('Dữ liệu không phải mảng JSON.','error');return;}
    if(!confirm('Ghi đè data/'+state.current+' trên GitHub bằng '+records.length+' bản ghi hiện tại?'))return;
    setBusy(true);try{
      // Re-read the branch and target file so an outdated SHA cannot silently overwrite a newer version.
      const remote=await api('GET','contents/data/'+state.current+'?ref='+encodeURIComponent(state.config.branch));
      if(remote.sha!==state.shas[state.current])throw Error('File trên GitHub đã thay đổi sau lần tải. Hãy tải lại dữ liệu trước khi lưu để tránh ghi đè thay đổi mới.');
      const content=JSON.stringify(records,null,2)+'\n';
      const result=await api('PUT','contents/data/'+state.current,{message:'Admin: cập nhật data/'+state.current,content:utf8B64(content),sha:remote.sha,branch:state.config.branch});
      state.shas[state.current]=result.content?.sha||'';state.modified.delete(state.current);
      if(!state.shas[state.current]){const refreshed=await api('GET','contents/data/'+state.current+'?ref='+encodeURIComponent(state.config.branch));state.shas[state.current]=refreshed.sha;}
      setNotice('Đã lưu thành công data/'+state.current+' lên GitHub. Commit: '+safe(result.commit?.sha).slice(0,7)+'. GitHub Pages có thể cần 1–3 phút để cập nhật.','success');setState('Đã lưu '+state.current,'ok');
    }catch(e){setNotice('Không thể lưu: '+e.message,'error');}
    finally{setBusy(false);updateDirty();}
  }
  function exportCurrent(){
    if(state.dirty){setNotice('Hãy áp dụng chỉnh sửa trước khi xuất JSON.','error');return;}
    const blob=new Blob([JSON.stringify(currentData(),null,2)+'\n'],{type:'application/json;charset=utf-8'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=state.current;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1500);
  }
  async function importCurrent(file){
    if(!file)return;if(state.dirty&&!confirm('Bạn có thay đổi chưa áp dụng. Thay thế toàn bộ danh mục bằng file nhập?'))return;
    try{const parsed=JSON.parse(await file.text());if(!Array.isArray(parsed))throw Error('File nhập phải chứa một mảng JSON [...] .');if(parsed.some(x=>!x||typeof x!=='object'||Array.isArray(x)))throw Error('Mỗi phần tử phải là một đối tượng JSON.');
      if(!confirm('Thay toàn bộ '+state.current+' bằng '+parsed.length+' bản ghi trong file '+file.name+'? Bản cũ sẽ chỉ bị thay thế trên bản nháp cho đến khi bạn lưu GitHub.'))return;
      // Ưu tiên các bản ghi mới từ file nhập lên đầu; giữ nguyên thứ tự của từng nhóm.
      const previous=currentData();
      const identity=record=>String(record.id||record.link||record.url||record.name||record.title||JSON.stringify(record));
      const previousIds=new Set(previous.map(identity));
      const newRecords=parsed.filter(record=>!previousIds.has(identity(record)));
      const existingRecords=parsed.filter(record=>previousIds.has(identity(record)));
      const ordered=[...newRecords,...existingRecords];
      state.files[state.current]=ordered;state.modified.add(state.current);state.selected=ordered.length?0:-1;state.dirty=false;renderAll();renderForm();updateDirty();setNotice('Đã nhập '+ordered.length+' bản ghi. Mục mới được đưa lên đầu danh sách. Kiểm tra dữ liệu rồi nhấn lưu lên GitHub.','success');
    }catch(e){setNotice('Không thể nhập JSON: '+e.message,'error');}
    $('importInput').value='';
  }
  function switchFile(file){
    if(!FILES.some(x=>x.file===file))return;if(state.dirty&&!confirm('Bỏ thay đổi trong biểu mẫu chưa áp dụng?'))return;
    state.current=file;renderAll();
  }
  function setupDefaults(){
    const host=location.hostname;
    if(host.endsWith('.github.io')){$('owner').value=host.split('.')[0];const segments=location.pathname.split('/').filter(Boolean);$('repo').value=(segments.length && !segments[0].endsWith('.html'))?segments[0]:host;}
    try{const saved=JSON.parse(localStorage.getItem('nghia-data-admin-config')||'null');if(saved){$('owner').value=saved.owner||$('owner').value;$('repo').value=saved.repo||$('repo').value;$('branch').value=saved.branch||'main';}}catch(_){}
  }
  $('connectBtn').addEventListener('click',connect);
  $('addAdBtn').addEventListener('click',addAd);
  $('saveAdsBtn').addEventListener('click',saveAds);
  $('toggleToken').addEventListener('click',()=>{$('token').type=$('token').type==='password'?'text':'password';$('toggleToken').textContent=$('token').type==='password'?'Hiện':'Ẩn';});
  $('fileList').addEventListener('click',e=>{const button=e.target.closest('[data-file]');if(button)switchFile(button.dataset.file);});
  $('searchRecords').addEventListener('input',renderRecords);
  $('addRecordBtn').addEventListener('click',addRecord);
  $('applyRecordBtn').addEventListener('click',applyRecord);
  $('deleteRecordBtn').addEventListener('click',deleteRecord);
  $('saveGithubBtn').addEventListener('click',saveCurrent);
  $('exportBtn').addEventListener('click',exportCurrent);
  $('importBtn').addEventListener('click',()=>$('importInput').click());
  $('importInput').addEventListener('change',e=>importCurrent(e.target.files?.[0]));
  ['owner','repo','branch'].forEach(id=>$(id).addEventListener('change',()=>{try{const c={owner:$('owner').value.trim(),repo:$('repo').value.trim(),branch:$('branch').value.trim()};localStorage.setItem('nghia-data-admin-config',JSON.stringify(c));}catch(_){}}));
  setupDefaults();renderAll();
})();
