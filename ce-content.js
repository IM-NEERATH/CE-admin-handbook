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
      const wrapper=document.createElement('div'); wrapper.style.marginBottom=b.space+'px'; wrapper.style.minWidth='0';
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
    const {data,error}=await client.auth.getUser();if(error||!data.user)throw Error('กรุณาเข้าสู่ระบบใหม่');
    const {data:p,error:pe}=await client.from('profiles').select('role,is_active').eq('id',data.user.id).single();
    if(pe||!p?.is_active||!['admin','trainee','viewer'].includes(p.role))throw Error('ไม่มีสิทธิ์เข้าใช้งาน');
    return p;
  }
  async function load(client,stage){
    const {data,error}=await client.from(TABLE).select('blocks,updated_at').eq('page_key',PAGE).eq('stage',stage).maybeSingle();
    if(error)throw error;return data?{blocks:normalize(data.blocks),updated_at:data.updated_at}:null;
  }
  async function save(client,stage,blocks){
    if((await profile(client)).role!=='admin')throw Error('เฉพาะ Admin เท่านั้น');
    if(blocks.length>200)throw Error('รองรับไม่เกิน 200 องค์ประกอบในหน้านี้');
    const clean=normalize(blocks);
    if(clean.some((b,i)=>b.type==='image'&&!b.src&&blocks[i]?.src))throw Error('พบรูปภาพที่ไม่รองรับ');
    if(new Blob([JSON.stringify(clean)]).size>LIMIT)throw Error('เนื้อหารวมใหญ่เกิน 5 MB กรุณาลดขนาดรูปภาพ');
    const {data,error}=await client.from(TABLE).upsert({page_key:PAGE,stage,blocks:clean,updated_at:new Date().toISOString()},{onConflict:'page_key,stage'}).select('updated_at').single();
    if(error)throw error;return data;
  }
  return {normalize,render,load,save,profile,fonts};
})();
