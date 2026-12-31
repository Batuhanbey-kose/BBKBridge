import {
  ArrowUpRight,ArrowDownLeft,ArrowRight,ArrowLeft,Copy,Link2,Clock3,CalendarClock,Timer,CircleCheck,CircleHelp,Check,X,
  LoaderCircle,QrCode,ScanQrCode,Search,ListFilter,SlidersHorizontal,LockKeyhole,KeyRound,ChevronDown,ChevronRight,
  Wifi,Monitor,Smartphone,Laptop,FolderOpen,File,FileText,Files,Clipboard,ClipboardPaste,History,Trash2,RefreshCw,
  RotateCcw,Send,Share2,Plus,Shield,ShieldCheck,ShieldAlert,Fingerprint,CircleAlert,Eye,EyeOff,Info,Download,
  Upload,CloudOff,AppWindow,LayoutGrid,LayoutDashboard,List,ChartBar,ChartColumn,Bell,Camera,Mic,MapPin,Phone,
  MessageSquare,ContactRound,CalendarDays,Images,Video,Music2,FolderKey,FolderClosed,HardDrive,Bluetooth,ScanEye,
  Radio,UserRound,Mail,Activity,Globe,Cable,MonitorSmartphone,BadgeCheck,CircleStop,Palette,ExternalLink,Focus,
  Infinity as Endless,Star,SquareStack,BookOpen,MousePointer2,Ban,WifiOff,Database,Settings,Unlink,Zap,FileUp,
  FileDown,AlignLeft,CalendarRange,FolderUp,ShieldEllipsis,CopyCheck
} from 'lucide'
const glyphs={ArrowUpRight,ArrowDownLeft,ArrowRight,ArrowLeft,Copy,Link2,Clock3,CalendarClock,Timer,CircleCheck,CircleHelp,Check,X,
  LoaderCircle,QrCode,ScanQrCode,Search,ListFilter,SlidersHorizontal,LockKeyhole,KeyRound,ChevronDown,ChevronRight,
  Wifi,Monitor,Smartphone,Laptop,FolderOpen,File,FileText,Files,Clipboard,ClipboardPaste,History,Trash2,RefreshCw,
  RotateCcw,Send,Share2,Plus,Shield,ShieldCheck,ShieldAlert,Fingerprint,CircleAlert,Eye,EyeOff,Info,Download,
  Upload,CloudOff,AppWindow,LayoutGrid,LayoutDashboard,List,ChartBar,ChartColumn,Bell,Camera,Mic,MapPin,Phone,
  MessageSquare,ContactRound,CalendarDays,Images,Video,Music2,FolderKey,FolderClosed,HardDrive,Bluetooth,ScanEye,
  Radio,UserRound,Mail,Activity,Globe,Cable,MonitorSmartphone,BadgeCheck,CircleStop,Palette,ExternalLink,Focus,
  Endless,Star,SquareStack,BookOpen,MousePointer2,Ban,WifiOff,Database,Settings,Unlink,Zap,FileUp,FileDown,AlignLeft,
  CalendarRange,FolderUp,ShieldEllipsis,CopyCheck}
export const $=sel=>document.querySelector(sel)
export const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
export const icon=(name,size=19)=>`<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round">${(glyphs[name]||Info).map(([tag,attrs])=>`<${tag} ${Object.entries(attrs).map(([k,v])=>`${k}="${v}"`).join(' ')}/>`).join('')}</svg>`
export const product=document.body.dataset.product
const isBridge=product==='Bridge'
export const mark=`<span class="mark"><svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="${isBridge?5:4.4}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${isBridge?'M14 24H49M40 15L49 24 40 33M50 40H15M24 31L15 40 24 49':'M32 11L49 18V30Q49 44 32 52Q15 44 15 30V18ZM24 31L30 37 41 25'}"/></svg></span>`
export const logo=`<div class="logo">${mark}<span>BBK <b>${product}</b></span></div>`
export const size=n=>n<0?'Boyut bilinmiyor':n<1024?`${n} B`:n<1048576?`${(n/1024).toLocaleString('tr-TR',{maximumFractionDigits:1})} KB`:`${(n/1048576).toLocaleString('tr-TR',{maximumFractionDigits:1})} MB`
export const date=n=>new Date(n).toLocaleString('tr-TR',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})
export const spin=`<span class="spin">${icon('LoaderCircle')}</span>`
export const button=(act,label,glyph,kind='btn',extra='')=>`<button type="button" class="${kind}" data-act="${act}" ${extra}>${glyph?icon(glyph,18):''}${label}</button>`
export const tool=(act,label,glyph,extra='')=>button(act,'',glyph,'tool',`aria-label="${label}" title="${label}" ${extra}`)
export const empty=(glyph,title,desc)=>`<div class="empty"><span class="tile">${icon(glyph,22)}</span><div><strong>${title}</strong><p>${desc}</p></div></div>`
export const hint=(glyph,txt)=>`<div class="hint">${icon(glyph,17)}<span>${txt}</span></div>`
export const opts=(entries,sel)=>entries.map(([v,k])=>`<option value="${esc(v)}" ${String(v)===String(sel)?'selected':''}>${esc(k)}</option>`).join('')
export const select=(id,entries,sel,name)=>`<div class="select"><select id="${id}" aria-label="${name}">${opts(entries,sel)}</select>${icon('ChevronDown',16)}</div>`
export const toggle=(id,state,title,sub)=>`<label class="toggle"><span><strong>${title}</strong>${sub?`<small>${sub}</small>`:''}</span><input id="${id}" type="checkbox" ${state?'checked':''} role="switch"><i></i></label>`
export const setting=(title,sub,field)=>`<div class="setting"><div><strong>${title}</strong><small>${sub}</small></div>${field}</div>`
export const themes={mint:['Nane','#59e7c2','#111d22'],iris:['İris','#a6baff','#171d30'],violet:['Ametist','#d1a2ff','#211a30'],ember:['Gün batımı','#ffac80','#261b1c'],black:['AMOLED','#a1eca1','#020403'],ice:['Buz','#127768','#edf4f7']}
export const state={page:'',device:{},prefs:{},modal:'',platform:'',busy:false}
const pending=new Map()
let msgId=0,toastTimer,config,cleanup,previousFocus
const storage=`bbk.${product}.prefs.v1`
export function call(method,args={}){
  return new Promise((resolve,reject)=>{
    const id=++msgId
    const payload=JSON.stringify({method,id,args})
    if(payload.length>399000)return reject(new Error('İçerik çok uzun. Dosya olarak gönder.'))
    pending.set(id,{resolve,reject})
    try{
      if(window.BBKNative)window.BBKNative.postMessage(payload)
      else if(window.chrome?.webview)window.chrome.webview.postMessage(payload)
      else throw new Error('Uygulamayı APK veya EXE dosyasından aç.')
    }catch(err){pending.delete(id);reject(err)}
  })
}
window.nativeReply=({id,result,error})=>{
  const action=pending.get(id)
  if(!action)return
  pending.delete(id)
  if(error)action.reject(new Error(error))
  else action.resolve(result)
}
window.chrome?.webview?.addEventListener('message',ev=>window.nativeReply(ev.data))
export function toast(msg,bad=false){
  const t=$('#toast')
  clearTimeout(toastTimer)
  t.className='show'+(bad?' bad':'')
  t.innerHTML=icon(bad?'CircleAlert':'CircleCheck',18)+`<span>${esc(msg)}</span>`
  toastTimer=setTimeout(()=>{t.className=''},bad?5200:2700)
}
export async function working(b,fn){
  if(b?.disabled || state.busy)return
  let old=b?.innerHTML
  if(b){b.disabled=true;b.innerHTML=spin}
  state.busy=true
  try{return await fn()}
  finally{state.busy=false;if(b){b.disabled=false;b.innerHTML=old}}
}
export function close(){
  if(cleanup){cleanup();cleanup=null}
  if(!state.modal)return
  state.modal=''
  $('#overlay').innerHTML=''
  $('#app').removeAttribute('inert')
  document.body.classList.remove('modal-open')
  if(previousFocus?.isConnected)previousFocus.focus({preventScroll:true})
}
export function modal(key,title,content,finish=null,extra=''){
  close()
  previousFocus=document.activeElement
  cleanup=finish
  state.modal=key
  document.body.classList.add('modal-open')
  $('#app').setAttribute('inert','')
  $('#overlay').innerHTML=`<div class="scrim"><section class="modal ${extra}" role="dialog" aria-modal="true" aria-labelledby="modalTitle"><div class="modal-top"><h2 id="modalTitle">${title}</h2>${tool('close','Kapat','X')}</div><div class="modal-body">${content}</div></section></div>`
  $('#overlay .tool')?.focus({preventScroll:true})
}
export const save=()=>{
  try{localStorage.setItem(storage,JSON.stringify(state.prefs))}
  catch{toast('Tercihler bu cihazda kaydedilemedi.',true)}
}
function appearance(){
  document.documentElement.dataset.theme=state.prefs.theme
  document.documentElement.classList.toggle('large',!!state.prefs.large)
}
export function go(page){
  close()
  const changed=page!==state.page
  if(changed)config.leave?.(state.page)
  state.page=page
  document.querySelectorAll('[data-page]').forEach(b=>{
    const on=b.dataset.page===page
    b.classList.toggle('active',on)
    if(on)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current')
  })
  if(changed)window.scrollTo(0,0)
  if(page==='settings')settings()
  else config.render(page)
}
export function header(title,sub,action=''){
  return `<header class="page-head"><div><h1>${title}</h1><p>${sub}</p></div><div class="head-actions">${action}${tool('help','Nasıl çalışır?','CircleHelp')}</div></header>`
}
function settings(){
  const p=state.prefs
  $('#main').innerHTML=header('Ayarlar','Tercihlerin yalnızca bu cihazda saklanır.')+`
  <div class="stack settings-page">
  <section class="panel"><h2>${icon('Palette')} Görünüm</h2>
  <div class="themes">${Object.entries(themes).map(([key,[name,color,bg]])=>`<button data-act="theme" data-key="${key}" aria-pressed="${key===p.theme}" class="theme" style="--swatch:${color};--sample:${bg}"><span><i></i><i></i>${key===p.theme?icon('CircleCheck',17):''}</span>${name}</button>`).join('')}</div>
  ${toggle('large',p.large,'Büyük yazılar','Metinleri daha rahat okumak için büyüt.')}</section>
  ${config.settings()}
  <section class="panel"><h2>${icon('Info')} BBK ${product} <small class="version">v1.0.0</small></h2>
  <div class="row wrap">${button('help','Kullanım rehberi','BookOpen')}${button('licenses','Lisanslar','FileText')}${button('reset','Ayarları sıfırla','RotateCcw','btn quiet')}</div></section></div>`
}
function shell(){
  const nav=config.nav.concat([['settings','Ayarlar','Settings']])
  const platform=state.platform==='win'?'Windows':'Android'
  $('#app').innerHTML=`<aside>${logo}<nav aria-label="Ana menü">
  ${nav.map(([key,title,glyph])=>`<button type="button" data-page="${key}">${icon(glyph,21)}<span>${title}</span><span class="count" hidden></span></button>`).join('')}</nav>
  <div class="device">${icon(state.platform==='win'?'Laptop':'Smartphone',21)}<div><strong>${esc(state.device.label)}</strong><small>${platform} · v1.0.0</small></div></div></aside>
  <div class="mobile-bar">${logo}${tool('help','Nasıl çalışır?','CircleHelp')}</div>
  <main id="main"></main>`
}
export function badge(page,num){
  const element=$(`[data-page="${page}"] .count`)
  if(element){element.hidden=!num;element.textContent=num}
}
export async function start(app){
  config=app
  let prefs={}
  try{prefs=JSON.parse(localStorage.getItem(storage)||'{}')}catch{}
  state.prefs={...config.defaults,...prefs}
  if(!Object.hasOwnProperty.call(themes,state.prefs.theme))state.prefs.theme=config.defaults.theme
  appearance()
  $('#app').innerHTML=`<div class="launch">${logo}${spin}</div>`
  try{
    state.device=await call('init')
    state.platform=state.device.platform
    document.body.dataset.platform=state.platform
    shell()
    config.setup?.()
    go(config.nav[0][0])
    await config.ready?.()
  }catch(e){$('#app').innerHTML=`<div class="launch">${logo}<p>${esc(e.message)}</p>${button('retry','Tekrar dene','RotateCcw')}</div>`}
}
window.handleBack=()=>{
  if(state.busy)return true
  if(state.modal){close();return true}
  if(config?.back?.())return true
  if(config && state.page!==config.nav[0][0]){go(config.nav[0][0]);return true}
  return false
}
document.addEventListener('keydown',e=>{
  if(e.key==='Escape' && state.modal && !state.busy){e.preventDefault();close()}
  if(e.key==='Tab' && state.modal){
    const tabs=[...document.querySelectorAll('#overlay button:not(:disabled),#overlay input,#overlay select,#overlay textarea')].filter(el=>el.offsetWidth>0)
    if(!tabs.length)return
    const a=tabs[0],b=tabs[tabs.length-1]
    if(e.shiftKey && document.activeElement===a){e.preventDefault();b.focus()}
    else if(!e.shiftKey && document.activeElement===b){e.preventDefault();a.focus()}
  }
})
document.addEventListener('click',async e=>{
  if(!config || state.busy)return
  if(e.target.classList.contains('scrim')){close();return}
  const b=e.target.closest('[data-act],[data-page]')
  if(!b || b.disabled)return
  const a=b.dataset.act
  try{
    if(b.dataset.page){go(b.dataset.page);return}
    switch(a){
      case 'retry':return start(config)
      case 'close':return close()
      case 'licenses':return modal('licenses','Açık kaynak lisansları',`<pre class="license">${esc(__LICENSES__)}</pre>`)
      case 'help':return modal('help',`BBK ${product} nasıl çalışır?`,config.help())
      case 'theme':
        state.prefs.theme=b.dataset.key;save();appearance();settings();return
      case 'reset':
        return modal('reset','Ayarlar sıfırlansın mı?',`<p>Görünüm ve uygulama tercihlerin varsayılana döner.</p><div class="row end">${button('close','Vazgeç')}${button('yes-reset','Sıfırla','RotateCcw','btn primary')}</div>`)
      case 'yes-reset':
        state.prefs={...config.defaults};save();appearance();close();config.reset?.();settings();toast('Ayarlar sıfırlandı.');return
      default:await config.action(a,b)
    }
  }catch(error){toast(error.message||'İşlem tamamlanamadı.',true)}
})
document.addEventListener('change',e=>{
  if(e.target.id==='large'){state.prefs.large=e.target.checked;save();appearance()}
  else config?.change?.(e.target)
})
