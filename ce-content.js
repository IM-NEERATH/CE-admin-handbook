/* CE Admin Knowledge: safe, structured content blocks. No executable HTML. */
window.CEContent = (() => {
  const PAGE='samsung-product', TABLE='ce_content_pages', LIMIT=5*1024*1024;
  const fonts={system:'var(--ce-font, var(--font, Tahoma, sans-serif))',tahoma:'Tahoma, sans-serif',arial:'Arial, Tahoma, sans-serif',serif:'Georgia, Tahoma, serif'};
  const types=['heading','text','image','divider'];
  const clamp=(v,min,max,def)=>Number.isFinite(Number(v))?Math.min(max,Math.max(min,Number(v))):def;
  const imageOK=s=>typeof s==='string'&&s.length<=1.5*1024*1024&&/^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$/.test(s);
  function normalize(raw){
    if(!Array.isArray(raw))return [];
    return raw.slice(0,200).filter(b=>b&&types.includes(b.type)).map(b=>({
      id:typeof b.id==='string'&&/^[a-zA-Z0-9-]{1,80}$/.test(b.id)?b.id:crypto.randomUUID(),
      type:b.type,text:typeof b.text==='string'?b.text.slice(0,50000):'',
      size:clamp(b.size,12,72,16),color:/^#[a-fA-F0-9]{6}$/.test(b.color)?b.color:'#24334d',
      font:Object.hasOwn(fonts,b.font)?b.font:'system',bold:b.bold===true,
      align:['left','center','right'].includes(b.align)?b.align:'left',space:clamp(b.space,0,80,10),
      width:clamp(b.width,10,100,100),alt:typeof b.alt==='string'?b.alt.slice(0,300):'',
      src:b.type==='image'&&imageOK(b.src)?b.src:''
    }));
  }
  function render(container,blocks){
    container.replaceChildren();
    for(const b of normalize(blocks)){
      const wrapper=document.createElement('div'); wrapper.dataset.blockType=b.type; wrapper.style.marginBottom=b.space+'px'; wrapper.style.minWidth='0';
      if(b.type==='heading'||b.type==='text'){
        const el=document.createElement(b.type==='heading'?'h3':'p');
        el.textContent=b.text;
        Object.assign(el.style,{fontSize:b.size+'px',color:b.color,fontFamily:fonts[b.font],fontWeight:b.bold?'700':'400',textAlign:b.align,whiteSpace:'pre-wrap',overflowWrap:'anywhere',lineHeight:b.type==='heading'?'1.35':'1.65',margin:'0'});
        wrapper.append(el);
      }else if(b.type==='divider'){
        const hr=document.createElement('hr');Object.assign(hr.style,{border:0,borderTop:'2px solid #dce4ef',margin:'10px 0'});wrapper.append(hr);
      }else if(b.src){
        const img=document.createElement('img');img.src=b.src;img.alt=b.alt;img.loading='lazy';
        Object.assign(img.style,{display:'block',maxWidth:'100%',width:b.width+'%',height:'auto',borderRadius:'7px',margin:b.align==='center'?'0 auto':b.align==='right'?'0 0 0 auto':'0 auto 0 0'});wrapper.append(img);
      }
      container.append(wrapper);
    }
  }
  async function profile(client){
    const {data,error}=await client.auth.getUser();if(error||!data.user)throw Error('Please sign in again.');
    const {data:p,error:pe}=await client.from('profiles').select('full_name,role,is_active').eq('id',data.user.id).single();
    if(pe||!p?.is_active||!['admin','trainee','viewer'].includes(p.role))throw Error('Access Denied.');
    return p;
  }
  async function load(client,stage){
    const {data,error}=await client.from(TABLE).select('blocks,updated_at').eq('page_key',PAGE).eq('stage',stage).maybeSingle();
    if(error)throw error;return data?{blocks:normalize(data.blocks),updated_at:data.updated_at}:null;
  }
  async function save(client,stage,blocks){
    if((await profile(client)).role!=='admin')throw Error('Admin access required.');
    if(blocks.length>200)throw Error('This page supports up to 200 elements.');
    const clean=normalize(blocks);
    if(clean.some((b,i)=>b.type==='image'&&!b.src&&blocks[i]?.src))throw Error('Unsupported image detected.');
    if(new Blob([JSON.stringify(clean)]).size>LIMIT)throw Error('Total content exceeds 5 MB. Reduce image sizes.');
    const {data,error}=await client.from(TABLE).upsert({page_key:PAGE,stage,blocks:clean,updated_at:new Date().toISOString()},{onConflict:'page_key,stage'}).select('updated_at').single();
    if(error)throw error;return data;
  }
  return {normalize,render,load,save,profile,fonts};
})();

window.CECMS = (() => {
 const table='ce_cms_pages';
 const meta='page_id,stage,parent_id,title,menu_title,description,icon,accent,card_image,sort_order,audience,visible,coming_soon,updated_at,design';
 const validId=s=>typeof s==='string'&&/^[a-z0-9-]{1,80}$/.test(s);
 const imageOK=s=>typeof s==='string'&&s.length<=1572864&&/^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$/.test(s);
 const sorted=rows=>[...rows].sort((a,b)=>a.sort_order-b.sort_order||a.page_id.localeCompare(b.page_id));
 function children(rows,id){return sorted(rows.filter(p=>p.parent_id===id))}
 function chain(rows,id){const map=new Map(rows.map(p=>[p.page_id,p])),result=[],seen=new Set();let p=map.get(id);while(p){if(seen.has(p.page_id)||result.length>50)return [];seen.add(p.page_id);result.unshift(p);if(p.page_id==='home')return result;p=map.get(p.parent_id)}return []}
 function allowed(rows,id,role){const path=chain(rows,id);return path.length>0&&path.every((p,i)=>p.visible&&(i===path.length-1||!p.coming_soon)&&(p.audience==='all'||role==='admin'||(p.audience==='trainee'&&role==='trainee')))}
 function clean(p,blocks,stage){
  if(!validId(p.page_id)||p.page_id!=='home'&&!validId(p.parent_id))throw Error('Invalid page or parent menu ID.');
  if(!p.title.trim()||!p.menu_title.trim())throw Error('Enter a page title and menu name.');
  if(blocks.length>200)throw Error('Up to 200 elements are supported.');
  if(p.coming_soon&&blocks.length)throw Error('Coming Soon pages must not contain content.');
  const blockData=CEContent.normalize(blocks);
  const out={page_id:p.page_id,stage,parent_id:p.page_id==='home'?null:p.parent_id,title:p.title.trim().slice(0,160),menu_title:p.menu_title.trim().slice(0,160),description:p.description.slice(0,1200),icon:p.icon.slice(0,24),accent:/^#[0-9a-f]{6}$/i.test(p.accent)?p.accent:'#123b70',card_image:imageOK(p.card_image)?p.card_image:'',sort_order:p.sort_order,audience:p.page_id==='home'?'all':p.audience,visible:p.page_id==='home'?true:p.visible,coming_soon:p.page_id==='home'?false:p.coming_soon,blocks:blockData,design:CEDesign.normalize(p.design),updated_at:new Date().toISOString()};
  if(new Blob([JSON.stringify(out)]).size>5*1024*1024)throw Error('Total content and images exceed 5 MB.');
  return out;
 }
 async function list(client,stage){let rows=[];for(let offset=0;offset<5000;offset+=100){const {data,error}=await client.from(table).select(meta).eq('stage',stage).order('page_id').range(offset,offset+99);if(error)throw error;rows.push(...data);if(data.length<100)return rows;}throw Error('Page limit exceeded.')}
 async function get(client,id,stage){const {data,error}=await client.from(table).select(meta+',blocks').eq('page_id',id).eq('stage',stage).maybeSingle();if(error)throw error;return data?{...data,blocks:CEContent.normalize(data.blocks)}:null}
 async function save(client,page,blocks,stage){if((await CEContent.profile(client)).role!=='admin')throw Error('Admin access required.');const stages=stage==='published'?['draft','published']:['draft'];const values=stages.map(s=>clean(page,blocks,s));const {data,error}=await client.from(table).upsert(values,{onConflict:'page_id,stage'}).select('page_id,stage,updated_at');if(error)throw error;if(data?.length!==stages.length)throw Error('Unable to confirm the save.');return data}
 function card(p,click,large=false){
  const b=document.createElement('button');b.type='button';b.className='cms-card'+(large?' cms-large':'');
  if(imageOK(p.card_image)){const img=document.createElement('img');img.src=p.card_image;img.alt='';img.className='cms-card-image';b.append(img)}
  else if(p.icon){const i=document.createElement('span');i.className='cms-icon';i.textContent=p.icon;b.append(i)}
  const h=document.createElement('strong');h.className='cms-card-name';h.textContent=p.menu_title;h.style.color=/^#[0-9a-f]{6}$/i.test(p.accent)?p.accent:'#123b70';b.append(h);
  if(p.title!==p.menu_title){const t=document.createElement('strong');t.className='cms-card-title';t.textContent=p.title;b.append(t)}
  if(p.description){const desc=document.createElement('span');desc.className='cms-card-desc';desc.textContent=p.description;b.append(desc)}
  if(large||p.coming_soon){const a=document.createElement('span');a.className='cms-card-action';a.textContent=p.coming_soon?'Coming Soon':'Explore Knowledge';b.append(a)}
  if(p.coming_soon){b.disabled=true;b.classList.add('soon')}else b.onclick=click;
  return b;
 }
 return {list,get,save,children,chain,allowed,card,imageOK,clean};
})();

// Per-page visual settings. Only enumerated choices, bounded numbers and hex colors.
window.CEDesign = (() => {
 const base={template:'classic',background:'#f4f7fc',surface:'#ffffff',headingColor:'#123b70',bannerColor:'#123b70',header:'auto',align:'left',width:0,menuColumns:0,contentColumns:1,gap:18,surfaceMode:'sheet',cardStyle:'standard'};
 const presets={
  classic:{...base},
  showcase:{...base,template:'showcase',background:'#f3f6fb',header:'banner',align:'center',width:1180,menuColumns:2,contentColumns:2,gap:24,surfaceMode:'cards',cardStyle:'showcase'},
  article:{...base,template:'article',background:'#ffffff',header:'plain',width:860,menuColumns:1,contentColumns:1,gap:20,surfaceMode:'plain',cardStyle:'standard'},
  dashboard:{...base,template:'dashboard',background:'#eef3f9',header:'plain',width:1360,menuColumns:3,contentColumns:3,gap:18,surfaceMode:'cards',cardStyle:'compact'},
  workflow:{...base,template:'workflow',background:'#f4f7fc',header:'plain',width:980,menuColumns:1,contentColumns:1,gap:16,surfaceMode:'cards',cardStyle:'compact'}
 };
 const options=(v,allowed,fallback)=>allowed.includes(v)?v:fallback;
 const number=(v,min,max,fallback)=>typeof v==='number'&&Number.isFinite(v)?Math.min(max,Math.max(min,Math.round(v))):fallback;
 const hex=(v,fallback)=>typeof v==='string'&&/^#[0-9a-f]{6}$/i.test(v)?v:fallback;
 function normalize(raw){
  if(!raw||typeof raw!=='object'||Array.isArray(raw)||Object.keys(raw).length===0)return {};
  const p=presets[options(raw.template,Object.keys(presets),'classic')];
  return {template:p.template,background:hex(raw.background,p.background),surface:hex(raw.surface,p.surface),headingColor:hex(raw.headingColor,p.headingColor),bannerColor:hex(raw.bannerColor,p.bannerColor),
    header:options(raw.header,['auto','banner','plain'],p.header),align:options(raw.align,['left','center','right'],p.align),
    width:raw.width===0?0:number(raw.width,600,1440,p.width),menuColumns:number(raw.menuColumns,0,4,p.menuColumns),contentColumns:number(raw.contentColumns,1,3,p.contentColumns),
    gap:number(raw.gap,8,40,p.gap),surfaceMode:options(raw.surfaceMode,['sheet','plain','cards'],p.surfaceMode),cardStyle:options(raw.cardStyle,['standard','showcase','compact'],p.cardStyle)};
 }
 function settings(raw){const d=normalize(raw);return Object.keys(d).length?d:{...base}}
 function preset(name){return name==='classic'?{}:{...(presets[name]||base)}}
 function isHero(page){const d=settings(page.design);return d.header==='banner'||(d.header==='auto'&&(page.page_id==='home'||page.parent_id==='home'))}
 function ink(hexColor){const rgb=hexColor.slice(1).match(/../g).map(x=>parseInt(x,16)/255).map(x=>x<=.04045?x/12.92:Math.pow((x+.055)/1.055,2.4));return (.2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2])>.179?'#17263e':'#ffffff'}
 function apply(root,page){
  const design=normalize(page.design),active=Object.keys(design).length>0,d=settings(design);
  root.toggleAttribute('data-ce-designed',active);
  root.dataset.ceTemplate=d.template;root.dataset.ceSurface=d.surfaceMode;root.dataset.ceCard=d.cardStyle;
  root.dataset.ceMenuColumns=d.menuColumns;root.dataset.ceContentColumns=d.contentColumns;
  const vars={'--pd-bg':d.background,'--pd-surface':d.surface,'--pd-title':d.headingColor,'--pd-banner':d.bannerColor,'--pd-banner-ink':ink(d.bannerColor),'--pd-ink':ink(d.background),'--pd-align':d.align,'--pd-gap':d.gap+'px','--pd-menu-cols':d.menuColumns||3,'--pd-content-cols':d.contentColumns,'--pd-width':d.width?d.width+'px':'1180px','--pd-preview-width':d.width?Math.min(100,d.width/1180*100)+'%':'100%'};
  Object.entries(vars).forEach(([k,v])=>active?root.style.setProperty(k,String(v)):root.style.removeProperty(k));
  return d;
 }
 return {settings,normalize,preset,isHero,apply};
})();
