import qr from 'qrcode-generator'
import jsQR from 'jsqr'
import {$,icon,esc,size,date,start,state,save,call,go,modal,close,toast,working,button,tool,header,empty,hint,setting,select,badge,toggle} from './common.js'

const times=[[5,'5 dakika'],[15,'15 dakika'],[30,'30 dakika'],[60,'1 saat'],[360,'6 saat'],[1440,'24 saat'],[4320,'3 gün'],[10080,'7 gün']]
const limits=[[1,'Tek sefer'],[3,'3 kez'],[5,'5 kez'],[0,'Sınırsız']]
const statuses={open:'Açık',pending:'Planlı',used:'Hak bitti',expired:'Süre doldu',revoked:'İptal edildi'}
const defaults={theme:'mint',large:false,limit:1,ttl:15,ip:'',keep:false}
const week=604800000
const fresh=()=>({type:'file',file:null,text:'',limit:state.prefs.limit,ttl:state.prefs.ttl,count:'2',schedule:'now',from:'',to:'',lock:false,pin:''})
let draft,incoming=null,url='',code='',shares=[],activeId='',ip='',polling=false
const live=s=>s.status==='open'||s.status==='pending'
const isPhone=()=>state.platform==='android'
const validLink=s=>/^http:\/\/(?:\d{1,3}\.){3}\d{1,3}:\d{4,5}\/#bbk1=[A-Za-z0-9_-]{43}(?:\.p)?$/.test(s)
const pinOK=s=>/^[0-9]{4,8}$/.test(s)
const access=s=>s.limit===1?'Tek kullanımlık':s.limit?`${s.limit} açılış`:'Sınırsız açılış'
const counter=s=>`${s.used} / ${s.limit||'∞'} açılış`
const pinField=(id,v)=>`<div class="password"><input id="${id}" aria-label="PIN" type="password" placeholder="4–8 rakam" autocomplete="off" inputmode="numeric" maxlength="8" value="${esc(v)}">${tool('eye','PIN’i göster veya gizle','Eye')}</div>`
function localDate(n){
  const d=new Date(n)
  return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16)
}
function netChoice(){
  const list=state.device.addresses
  ip=list[ip]?ip:list[state.prefs.ip]?state.prefs.ip:Object.keys(list)[0]
}
const network=()=>`<button data-act="network" class="pill ${ip==='127.0.0.1'?'amber':''}">${icon(ip==='127.0.0.1'?'Monitor':'Wifi',16)}<span>${ip==='127.0.0.1'?'Bu cihaz':esc(ip)}</span>${icon('ChevronDown',14)}</button>`
const netPanel=()=>`<div class="stack compact">${Object.entries(state.device.addresses).map(([key,label])=>`<button class="net-row ${key===ip?'chosen':''}" data-act="choose-net" data-ip="${esc(key)}">${icon(key==='127.0.0.1'?'Monitor':'Wifi',21)}<div><strong>${esc(label)}</strong><small>${esc(key)}</small></div>${key===ip?icon('Check'):''}</button>`).join('')}</div>
  ${hint('Info','Diğer cihazın bağlı olduğu yerel ağı seç. 127.0.0.1 adresi yalnızca bu cihazda çalışır. Açık bağlantılar varsa önce onları kapat.')}
  ${button('refresh-net','Ağları yenile','RefreshCw','btn full')}`
async function updateNetwork(){
  state.device=await call('init')
  netChoice()
  if(state.page==='send'||state.page==='receive')render(state.page)
  modal('network','Paylaşım ağı',netPanel())
}
const art=`<svg class="folder-art" viewBox="0 0 260 164" aria-hidden="true">
<defs><linearGradient id="flap" x1=".05" x2=".9" y1="0" y2="1"><stop stop-color="var(--a)"/><stop offset="1" stop-color="var(--deep)"/></linearGradient>
<linearGradient id="paper" x1="0" x2="1" y1="0" y2="1"><stop stop-color="#f8feff"/><stop offset="1" stop-color="#9cbdd4"/></linearGradient></defs>
<g fill="none" stroke="currentColor"><ellipse cx="130" cy="130" rx="107" ry="20" opacity=".14"/><ellipse cx="130" cy="130" rx="80" ry="14" opacity=".32"/>
<path d="M34 76h9m-4.5-4.5v9M214 43h10m-5-5v10M50 30h6m-3-3v6M205 104h6m-3-3v6" stroke-width="2" stroke-linecap="round" opacity=".7"/><circle cx="188" cy="14" r="2" opacity=".6"/></g>
<g transform="rotate(-6 130 90)"><path d="M66 57Q66 47 76 47H107L118 60H173Q185 60 185 72L182 123H77Q68 123 68 114Z" fill="var(--deep)" stroke="var(--a)" stroke-width="1.3"/>
<g transform="rotate(16 136 75)"><rect x="103" y="24" width="66" height="87" rx="7" fill="url(#paper)"/>
<path d="M115 40h40m-40 10h29m-29 10h39" stroke="#527a99" stroke-width="3.8" opacity=".55" stroke-linecap="round"/></g>
<path d="M69 117L77 79Q79 70 90 70H187Q199 70 196 82L186 122Q184 131 174 131H79Q66 131 69 117Z" fill="url(#flap)" stroke="var(--a)" stroke-width="1.8"/>
<path d="M132 113V87m-11 11 11-11 11 11" fill="none" stroke="var(--ink)" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/></g></svg>`
function fileArea(){
  const f=draft.file
  return `<div id="drop" class="drop ${f?'filled':''}"><button type="button" class="drop-pick" data-act="pick">
  ${f?`<span class="file-icon">${icon('File',39)}</span><strong class="break">${esc(f.name)}</strong><p>${size(f.size)}</p><span class="btn">${icon('FolderOpen',17)} Değiştir</span>`:
     `${art}<strong>${isPhone()?'Paylaşmak için dosya seç':'Dosyanı buraya bırak'}</strong><p>${isPhone()?'Fotoğraf, video veya belge':'veya cihazından seç'} · En fazla 32 MB</p><span class="btn tinted">${icon('Plus',18)} Dosya seç</span>`}
  </button>${f?tool('remove-file','Dosyayı kaldır','X'):''}</div>`
}
function textArea(){
  return `<div class="text-wrap"><textarea id="text" aria-label="Paylaşılacak metin" maxlength="60000" spellcheck="false" placeholder="Bir metin, not veya bağlantı yaz…">${esc(draft.text)}</textarea>
  <div class="row between">${button('clipboard','Panodan yapıştır','ClipboardPaste','text-button')}<small id="chars">${draft.text.length} / 60.000</small>${tool('clear-text','Metni temizle','Trash2')}</div></div>`
}
function composer(){
  const d=draft
  const enabled=d.type==='file'
  return `<section class="panel composer"><div class="row between"><h2>${icon('FolderUp')} İçerik</h2>
    <div class="segments"><button data-act="file-mode" aria-pressed="${enabled}">${icon('File',16)}Dosya</button><button data-act="text-mode" aria-pressed="${!enabled}">${icon('AlignLeft',16)}Metin</button></div></div>
    ${enabled?fileArea():textArea()}
    ${hint(ip==='127.0.0.1'?'CircleAlert':'MonitorSmartphone',ip==='127.0.0.1'?'Yalnızca bu cihazda açılır. Cihazlar arası aktarım için üstten bir ağ seç.':isPhone()?'Alıcı aynı ağda tarayıcıdan da açabilir.':'İki cihaz aynı ağda olmalı. Alıcı bağlantıyı tarayıcıdan da açabilir.')}</section>`
}
function rules(){
  const d=draft
  const field=(title,iconName,select,list='')=>`<div class="field"><div class="field-line"><span>${icon(iconName,17)}${title}</span>${select}</div>${list}</div>`
  const dateField=(id,value,label)=>`<input type="datetime-local" aria-label="${label}" id="${id}" value="${esc(value)}" min="${localDate(Date.now())}">`
  return `<section class="panel rules">
  <h2>${icon('SlidersHorizontal')} Erişim kuralları</h2>
  ${field('Başlangıç','CalendarClock',select('schedule',[['now','Hemen'],['plan','Tarih seç']],d.schedule,'Başlangıç'),d.schedule==='plan'?dateField('from',d.from,'Başlangıç zamanı'):'')}
  ${field('Geçerlilik','Timer',select('ttl',[...times,[-1,'Tarih seç']],d.ttl,'Geçerlilik'),d.ttl===-1?dateField('to',d.to,'Bitiş zamanı'):'')}
  ${field('Açılış sınırı','MousePointer2',select('limit',[...limits,[-1,'Sayı gir']],d.limit,'Açılış sınırı'),d.limit===-1?`<input id="count" type="number" aria-label="Açılış sayısı" min="1" max="100" inputmode="numeric" placeholder="1–100" value="${esc(d.count)}">`:'')}
  <div class="field">${toggle('lock',d.lock,'PIN koruması','')}${d.lock?pinField('pin',d.pin):''}</div>
  <div class="action-bottom">${button('create','Bağlantı ve QR oluştur','QrCode','btn primary full big')}
  <small class="center">${d.limit===1?'İlk açılışta bağlantı kapanır.':'Süre veya hak bitince bağlantı kapanır.'}</small></div></section>`
}
function updateRules(){
  const panel=$('.rules')
  if(panel)panel.outerHTML=rules()
}
function updateComposer(){
  const panel=$('.composer')
  if(panel)panel.outerHTML=composer()
}
const status=s=>`<span class="status ${s.status}"><i></i>${statuses[s.status]}</span>`
function listRow(s){
  return `<button class="share-row" data-act="show" data-id="${s.id}">
  <span class="tile">${icon(s.type==='file'?'File':'FileText',20)}</span>
  <div class="grow"><strong class="truncate">${esc(s.name)} ${s.pin?icon('LockKeyhole',13):''}</strong><small>${size(s.size)} · ${counter(s)} · ${s.status==='pending'?'Başlangıç '+date(s.start):live(s)?'Bitiş '+date(s.end):date(s.start)}</small></div>
  ${status(s)}${icon('ChevronRight',17)}</button>`
}
function drawList(){
  const opened=shares.filter(live)
  badge('history',opened.length)
  const l=$('#shares')
  const history=state.page==='history'
  if(!l)return
  const items=history?shares:opened
  const text=`<div class="row between list-title"><h2>${history?'Bu oturum':'Etkin paylaşımlar'} <span class="number">${items.length}</span></h2>${history?button('clear-shares','Bitenleri temizle','Trash2','text-button',items.some(s=>!live(s))?'':'disabled'):button('all-shares','Tümünü gör','ArrowRight','text-button reverse')}</div>
   <div class="list panel">${items.length?items.map(listRow).join(''):empty('Link2',history?'Henüz paylaşım yok':'Etkin bağlantı yok',history?'Bu oturumda oluşturduğun bağlantılar burada görünür.':'Oluşturduğun bağlantıları buradan yönetebilirsin.')}</div>`
  l.innerHTML=text
}
function generate(url){
  const q=qr(0,'M');q.addData(url);q.make()
  return `<div class="qr" role="img" aria-label="Paylaşım QR kodu">${q.createSvgTag({cellSize:6,scalable:true})}</div>`
}
function showShare(item){
  if(!item)throw new Error('Bu paylaşım artık mevcut değil.')
  const open=live(item)
  modal('share',open?'Bağlantı hazır':'Paylaşım ayrıntıları',`
  <div class="row between"><strong class="truncate">${esc(item.name)} · ${size(item.size)}</strong>${status(item)}</div>
  ${open?generate(item.url):''}
  <div class="summary-box"><div>${icon('Clock3',16)}${item.status==='pending'?'Başlangıç: ':''}${date(item.start)} – ${date(item.end)}</div><div>${icon('MousePointer2',16)}${counter(item)} · ${access(item)} ${item.pin?' · PIN':''}</div></div>
  ${open?`<div class="link-bar"><input readonly aria-label="Paylaşım bağlantısı" value="${esc(item.url)}">${tool('copy-link','Bağlantıyı kopyala','Copy')}</div>
    <div class="row">${button('copy-link','Bağlantıyı kopyala','Copy','btn primary grow')}${isPhone()?button('share-link','Paylaş','Share2'):''}</div>
    ${hint('Info',(item.url.startsWith('http://127.0.0.1:')?'Sadece bu cihazda çalışır. ':'')+(item.pin?'PIN’i ayrı ilet. ':'')+'Gönderici cihazı uyanık, Bridge’i açık tut. Önizleme hakkı harcamaz; içerik istendiğinde hak düşer.')}
    ${button('revoke','Bağlantıyı iptal et','Unlink','text-button danger center')}`:
    hint('CircleStop','Bu bağlantı artık içerik sağlamıyor. Alıcının kaydettiği kopyalar silinmez.')}`,()=>{activeId=''})
  activeId=item.id
}
async function refresh(){
  if(polling)return
  polling=true
  try{
    const list=await call('list')
    const before=shares.find(s=>s.id===activeId)
    if(JSON.stringify(list)===JSON.stringify(shares))return
    shares=list
    drawList()
    if(state.modal==='share'){
      const current=shares.find(s=>s.id===activeId)
      if(!current)close()
      else if(!before||before.status!==current.status||before.used!==current.used)showShare(current)
    }
    if(isPhone())await call('wake',{keep:state.prefs.keep&&shares.some(live)})
  }finally{polling=false}
}
async function create(b){
  const d=draft
  if(!ip)throw new Error('Paylaşım ağını seç.')
  if(d.type==='file'&&!d.file)throw new Error('Önce paylaşacağın dosyayı seç.')
  if(d.type==='text'&&!d.text.trim())throw new Error('Göndermek için metin yaz veya panodan yapıştır.')
  if(d.lock&&!pinOK(d.pin))throw new Error('PIN için 4–8 rakam gir.')
  const now=Date.now(),start=d.schedule==='plan'?new Date(d.from).getTime():0
  if(d.schedule==='plan'&&(!start||start<=now||start>now+week))throw new Error('Başlangıcı önümüzdeki 7 gün içinden seç.')
  const until=d.ttl===-1?new Date(d.to).getTime():0
  if(d.ttl===-1&&(!until||until<=(start||now)||until>(start||now)+week))throw new Error('Bitiş, başlangıçtan sonra ve en geç 7 gün içinde olmalı.')
  const limit=d.limit===-1?Number(d.count):d.limit
  if(!Number.isInteger(limit)||limit>100||limit<(d.limit===-1?1:0))throw new Error('Açılış sayısı 1 ile 100 arasında olmalı.')
  await working(b,async()=>{
    const item=await call('create',{type:d.type,ip,pin:d.lock?d.pin:'',text:d.type==='text'?d.text:'',limit,ttl:d.ttl,start,until})
    draft=fresh()
    render('send')
    showShare(item)
    await refresh()
  })
}
async function getClip(max){
  const value=await call('paste')
  if(!value)throw new Error('Panoda metin bulunamadı.')
  if(value.length>max)throw new Error('Panodaki metin çok uzun.')
  return value
}
async function copy(text){await call('copy',{text});toast('Panoya kopyalandı.')}
function receive(){
  if(incoming){
    const file=incoming.type==='file'
    return `<section class="panel receive stack"><h2>${icon('CircleCheck')} İçerik alındı</h2>
    <div class="row"><span class="tile">${icon(file?'File':'FileText',23)}</span><div class="grow"><strong class="break">${esc(incoming.name)}</strong><small>${size(incoming.size)}</small></div></div>
    ${file?hint('CircleAlert','Yalnızca kaynağına güvendiğin dosyaları kaydet. Dosya kendiliğinden açılmaz.'):`<textarea id="read" aria-label="Alınan metin" readonly>${esc(incoming.text)}</textarea>`}
    ${button(file?'save-file':'copy-text',file?'Farklı kaydet':'Metni kopyala',file?'Download':'Copy','btn primary big full')}
    ${button('forget','İçeriği kapat','X','text-button center')}</section>`
  }
  return `<section class="panel receive stack"><h2>${icon('Link2')} Paylaşım bağlantısı</h2>
  <div class="link-bar"><input id="url" type="url" maxlength="300" autocomplete="off" aria-label="Bağlantı" spellcheck="false" placeholder="http://…/#bbk1=…" value="${esc(url)}">${tool('paste-link','Bağlantıyı yapıştır','ClipboardPaste')}</div>
  <div id="recvLock" ${url.endsWith('.p')?'':'hidden'}><label class="label" for="recvPin">Göndericinin PIN’i</label>${pinField('recvPin',code)}</div>
  ${button('load','İçeriği aç','ArrowDownLeft','btn primary full big')}
  <div class="or"><small>veya</small></div>
  ${button('scan','QR kodu tara','ScanQrCode','btn full big')}
  ${hint('Info','İçeriği açtığında bir hak kullanılır. Göndericinin aynı ağda ve Bridge’in açık olması gerekir.')}</section>`
}
function putLink(v){
  if(!validLink(v.trim()))throw new Error('Geçerli bir BBK Bridge bağlantısı gerekli.')
  url=v.trim();code=''
  close()
  render('receive')
}
async function scan(){
  if(!navigator.mediaDevices?.getUserMedia)throw new Error('Kamera kullanılamıyor. Bağlantıyı yapıştırabilirsin.')
  let stream,id,stopped=false
  const stop=()=>{stopped=true;clearTimeout(id);stream?.getTracks().forEach(t=>t.stop())}
  modal('scan','QR kodu tara',`<div class="video"><video playsinline muted autoplay></video><span></span></div><p class="center">Bridge QR kodunu çerçevenin içine al.</p>`,stop)
  const video=$('video')
  try{
    stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'},width:{ideal:960}},audio:false})
    if(stopped){stop();return}
    video.srcObject=stream;await video.play()
    const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d',{willReadFrequently:true})
    function tick(){
      if(stopped)return
      if(video.videoWidth){
        canvas.width=Math.min(720,video.videoWidth);canvas.height=Math.round(canvas.width*video.videoHeight/video.videoWidth)
        ctx.drawImage(video,0,0,canvas.width,canvas.height)
        const match=jsQR(ctx.getImageData(0,0,canvas.width,canvas.height).data,canvas.width,canvas.height,{inversionAttempts:'dontInvert'})
        if(match){
          if(validLink(match.data)){putLink(match.data);toast('QR kodu okundu.');return}
          close();toast('Bu QR kodu bir Bridge bağlantısı içermiyor.',true);return
        }
      }
      id=setTimeout(tick,165)
    }
    tick()
  }catch{if(stopped)return;close();throw new Error('Kamera açılamadı. Kamera iznini kontrol et veya bağlantıyı yapıştır.')}
}
function render(page){
  const main=$('#main')
  if(page==='send')main.innerHTML=header('Yeni paylaşım','Dosya veya metni yerel ağında paylaş.',network())+
    `<div class="compose-grid">${composer()}${rules()}</div><div id="shares"></div>`
  else if(page==='receive')main.innerHTML=header('İçerik al','Bir bağlantı yapıştır veya QR kodu tara.',network())+receive()
  else if(page==='history')main.innerHTML=header('Bağlantılar','Açılışları takip et, planlarını gör veya erişimi iptal et.')+`<div id="shares" class="history-list"></div>`
  drawList()
}
function settings(){
  return `<section class="panel"><h2>${icon('SlidersHorizontal')} Yeni paylaşımlar</h2>
  ${setting('Ağ','Bağlantıların oluşturulacağı adres.',button('network',esc(ip),'Wifi'))}
  ${setting('Geçerlilik','Başlangıçtan itibaren.',select('pref-time',times,state.prefs.ttl,'Varsayılan süre'))}
  ${setting('Açılış sınırı','Tüm alıcıların toplamı.',select('pref-count',limits,state.prefs.limit,'Varsayılan açılış sınırı'))}
  ${isPhone()?toggle('keep',state.prefs.keep,'Ekranı açık tut','Etkin bağlantı varken Bridge ön plandaysa ekran uyumaz.') :''}
  </section>`
}
const help=()=>`<div class="guide"><h3>1. Aynı ağa bağlan</h3><p>İki cihazı güvendiğin aynı Wi-Fi ağına bağla. Üstteki adres bilgisinden Wi-Fi veya Ethernet’i seç. 127.0.0.1 yalnızca kendi cihazında çalışır.</p>
  <h3>2. Erişimi belirle</h3><p>Bir dosya veya metin seç. En çok 7 gün sonrasına planlayabilir, erişimi en fazla 7 gün açık tutabilirsin. 1–100 açılış ya da sınırsız kullanım seç. PIN’i bağlantıdan ayrı ilet.</p>
  <h3>3. Bağlantıyı ilet</h3><p>QR kodu ve bağlantı aynı hakkı kullanır. Alıcı Bridge içinden veya tarayıcıyla açabilir. “İçeriği aç” isteği kabul edildiğinde bir hak düşer; o sırada bağlantı kopsa bile hak geri gelmez. İptal etmek kaydedilen kopyaları silmez.</p>
  <h3>Gönderici açık kalmalı</h3><p>Bağlantılar bellektedir. Uygulama kapanırsa silinir. Android’de Bridge’i ön planda, cihazı uyanık tut. Ağ değişirse yeniden paylaş. Dosya başına 32 MB, etkin toplam 64 MB ve en çok 12 bağlantı.</p>
  <h3>Gizlilik</h3><p>İçerik AES-GCM ile şifrelenir. Bağlantı anahtarı içerir; yalnızca alıcıyla paylaş. Tarayıcı sayfası yerel HTTP üzerinden gelir. Hassas aktarımlarda Bridge’in Al ekranını kullan. Windows sorarsa yalnızca özel ağda izin ver.</p></div>`
async function action(a,b){
  const item=shares.find(x=>x.id===activeId)
  switch(a){
    case 'file-mode':case 'text-mode':draft.type=a==='file-mode'?'file':'text';return updateComposer()
    case 'pick':return working(b,async()=>{const f=await call('pick');if(f){draft.file=f;updateComposer()}})
    case 'remove-file':draft.file=null;await call('unpick');return updateComposer()
    case 'clipboard':draft.text=await getClip(60000);return updateComposer()
    case 'clear-text':draft.text='';return updateComposer()
    case 'create':return create(b)
    case 'eye':{
      const field=b.parentElement.querySelector('input')
      field.type=field.type==='password'?'text':'password'
      b.innerHTML=icon(field.type==='password'?'Eye':'EyeOff',17);return
    }
    case 'network':case 'refresh-net':return updateNetwork()
    case 'choose-net':
      if(shares.some(live)&&ip!==b.dataset.ip)throw new Error('Ağ değiştirmek için önce etkin bağlantıları kapat.')
      ip=state.prefs.ip=b.dataset.ip;save();return go(state.page)
    case 'show':return showShare(shares.find(x=>x.id===b.dataset.id))
    case 'all-shares':return go('history')
    case 'copy-link':case 'share-link':
      if(!item?.url)throw new Error('Bağlantı kapatıldı.')
      if(a==='share-link')return call('share',{text:item.url})
      return copy(item.url)
    case 'revoke':
      if(!item)return close()
      return modal('revoke','Erişimi iptal et',`<p>Bu bağlantı ve QR koduyla yeni içerik alınamayacak.</p><div class="row end">${button('show','Vazgeç',null,'btn',`data-id="${item.id}"`)}${button('confirm-revoke','İptal et','Unlink','btn danger',`data-id="${item.id}"`)}</div>`)
    case 'confirm-revoke':await call('revoke',{id:b.dataset.id});close();await refresh();return toast('Bağlantı kapatıldı.')
    case 'clear-shares':await call('clear');await refresh();return toast('Biten paylaşımlar temizlendi.')
    case 'paste-link':return putLink(await getClip(300))
    case 'scan':return scan()
    case 'load':
      if(!validLink(url))throw new Error('Geçerli bir BBK bağlantısı yapıştır.')
      if(url.endsWith('.p')&&!pinOK(code))throw new Error('Göndericinin belirlediği PIN’i gir.')
      return working(b,async()=>{
        incoming=await call('load',{url,pin:url.endsWith('.p')?code:''})
        url='';code='';render('receive');await refresh()
      })
    case 'copy-text':return copy(incoming.text)
    case 'save-file':return working(b,async()=>{if(await call('save'))toast('Dosya kaydedildi.')})
    case 'forget':await call('forget');incoming=null;return render('receive')
  }
}
function change(el){
  switch(el.id){
    case 'lock':draft.lock=el.checked;draft.pin='';break
    case 'ttl':draft.ttl=Number(el.value);if(draft.ttl===-1&&!draft.to)draft.to=localDate((new Date(draft.from).getTime()||Date.now())+3600000);break
    case 'limit':draft.limit=Number(el.value);break
    case 'schedule':draft.schedule=el.value;if(!draft.from)draft.from=localDate(Date.now()+900000);break
    case 'pref-time':state.prefs.ttl=draft.ttl=Number(el.value);save();return
    case 'pref-count':state.prefs.limit=draft.limit=Number(el.value);save();return
    case 'keep':
      state.prefs.keep=el.checked;save()
      call('wake',{keep:el.checked&&shares.some(live)}).catch(e=>toast(e.message,true));return
    default:return
  }
  updateRules()
}
document.addEventListener('input',e=>{
  const {id,value}=e.target
  if(['text','pin','from','to','count'].includes(id))draft[id]=value
  if(id==='text')$('#chars').textContent=`${value.length} / 60.000`
  if(id==='url'){url=value.trim();code='';$('#recvPin').value='';$('#recvLock').hidden=!url.endsWith('.p')}
  if(id==='recvPin')code=value
})
function setup(){
  draft=fresh();netChoice()
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden&&state.modal==='scan')close()
    if(!document.hidden)refresh().catch(()=>{})
  })
  if(isPhone())return
  document.addEventListener('dragover',e=>{
    e.preventDefault()
    if(e.target.closest('#drop')&&!state.busy)$('#drop').classList.add('drag')
    else $('#drop')?.classList.remove('drag')
  })
  document.addEventListener('dragleave',e=>{if(!e.relatedTarget)$('#drop')?.classList.remove('drag')})
  document.addEventListener('drop',async e=>{
    e.preventDefault()
    $('#drop')?.classList.remove('drag')
    if(state.busy||state.modal||!e.target.closest('#drop'))return
    const f=e.dataTransfer.files[0]
    if(e.dataTransfer.files.length!==1||!f.size||f.size>33554432)return toast('Tek bir dosya bırak. Boyut 1 bayt ile 32 MB arasında olmalı.',true)
    try{
      await working($('.drop-pick'),async()=>{
        await call('dropBegin',{name:f.name,size:f.size})
        for(let i=0;i<f.size;i+=196608){
          const chunk=new Uint8Array(await f.slice(i,i+196608).arrayBuffer())
          let raw=''
          for(let k=0;k<chunk.length;k+=8192)raw+=String.fromCharCode(...chunk.subarray(k,k+8192))
          await call('dropData',{data:btoa(raw)})
        }
        draft.file=await call('dropEnd')
        updateComposer()
      })
    }catch(err){toast(err.message,true)}
  })
}
start({defaults,nav:[['send','Gönder','ArrowUpRight'],['receive','Al','ArrowDownLeft'],['history','Bağlantılar','Link2']],
  render,action,change,setup,settings,help,
  reset(){draft=fresh();if(!shares.some(live)){ip='';netChoice()}if(isPhone())call('wake',{keep:false}).catch(()=>{})},
  async ready(){
    await refresh()
    setInterval(()=>{if(!document.hidden&&!state.busy&&shares.some(live))refresh().catch(()=>{})},2000)
  }
})
