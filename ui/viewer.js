import {gcm} from '@noble/ciphers/aes.js'
import {sha256} from '@noble/hashes/sha2.js'
import {$,logo,icon,esc,size,date,button,hint,toast,spin} from './common.js'

document.body.className='viewer'
document.documentElement.dataset.theme='mint'
const key=location.hash.match(/^#bbk1=([a-zA-Z0-9_-]{43})(\.p)?$/)
const enc=b=>btoa(String.fromCharCode(...b)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=/g,'')
const dec=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')+'='),c=>c.charCodeAt(0))
const utf8=new TextDecoder()
let blobURL
function page(html){
  $('#app').innerHTML=`<div class="viewer-wrap">${logo}<section class="panel stack">${html}</section><small class="center">BBK Bridge · Yerel ağ paylaşımı</small></div>`
}
function clear(){
  if(blobURL)URL.revokeObjectURL(blobURL)
  blobURL=''
  page(`<h2>${icon('CircleStop')} İçerik kapatıldı</h2><p>Bu sayfadaki içerik temizlendi.</p>`)
}
function openResult(type,name,bytes){
  history.replaceState(null,'',location.pathname)
  const file=type==='file'
  page(`<span class="big-icon">${icon(file?'FileDown':'FileText',32)}</span>
  <h1 class="center">İçerik alındı</h1>
  ${file?`<div class="center"><strong class="break">${esc(name)}</strong><small>${size(bytes.length)}</small></div>
  ${hint('CircleAlert','Sadece güvendiğin göndericilerden gelen dosyaları kaydet.')}
  <a id="download" class="btn primary full big">${icon('Download')} Dosyayı kaydet</a>`:
  `<textarea id="output" readonly aria-label="Alınan metin"></textarea>${button('copy','Metni kopyala','Copy','btn primary big full')}`}
  ${button('clear','İçeriği kapat','X','text-button center')}`)
  if(file){
    blobURL=URL.createObjectURL(new Blob([bytes],{type:'application/octet-stream'}))
    const link=$('#download')
    link.href=blobURL
    link.download=name
  }else{
    $('#output').value=utf8.decode(bytes)
    $('[data-act=copy]').onclick=async()=>{
      try{
        if(navigator.clipboard?.writeText)await navigator.clipboard.writeText($('#output').value)
        else{
          $('#output').select()
          if(!document.execCommand('copy'))throw new Error()
        }
        toast('Metin kopyalandı.')
      }catch{$('#output').select();toast('Seçili metni kopyalayabilirsin.',true)}
    }
  }
  $('[data-act=clear]').onclick=clear
}
async function load(e){
  e.preventDefault()
  const pin=$('#pin')?.value||''
  if(key[2]&&!/^\d{4,8}$/.test(pin)){toast('4–8 rakamlı PIN’i gir.',true);return}
  const button=$('[data-act="open"]')
  if(button.disabled)return
  const label=button.innerHTML
  button.disabled=true;button.innerHTML=spin+'Alınıyor…'
  const abort=new AbortController(),timeout=setTimeout(()=>abort.abort(),100000)
  try{
    const lookup=enc(sha256(new TextEncoder().encode(`bbk1|${key[1]}|${pin}`)))
    const res=await fetch('/v1/get/'+lookup,{method:'POST',headers:{'X-BBK':'1'},credentials:'omit',redirect:'error',cache:'no-store',signal:abort.signal})
    if(res.status===425){
      const data=await res.json()
      $('#notice').textContent=`Bağlantı ${date(data.start)} itibarıyla açılacak.`
      return
    }
    if(res.status===429){$('#notice').textContent='Çok fazla hatalı deneme. Bir dakika sonra tekrar dene.';return}
    if(!res.ok){$('#notice').textContent='Bağlantı kapanmış, kullanım hakkı bitmiş veya PIN hatalı.';return}
    const length=Number(res.headers.get('Content-Length'))
    if(!(length>=34&&length<=33554432+4096))throw new Error()
    const bytes=new Uint8Array(await res.arrayBuffer())
    if(bytes.length!==length)throw new Error()
    const plain=gcm(dec(key[1]),bytes.subarray(0,12)).decrypt(bytes.subarray(12))
    const n=new DataView(plain.buffer,plain.byteOffset,plain.byteLength).getUint32(0)
    if(n<1||n>3072||n+4>=plain.length)throw new Error()
    const meta=JSON.parse(utf8.decode(plain.subarray(4,4+n)))
    if(!['file','text'].includes(meta.type)||meta.type==='text'&&plain.length>270000)throw new Error()
    let name=String(meta.name).replace(/[\\/:*?"<>|\x00-\x1f\u202a-\u202e\u2066-\u2069]/g,'_').trim().replace(/^[.]+|[.]+$/g,'')
    if(!name||name.length>200)name='BBK-dosya.bin'
    if(/\.(?:exe|apk|cmd|vbs|hta|bat|scr|msi|lnk|reg|url|ps1|js|com|cpl|chm|wsf|pif|scf|jse)$/i.test(name))name+='.bin'
    openResult(meta.type,name,plain.subarray(4+n))
  }catch{
    const label=$('#notice')
    if(label)label.textContent='İçerik alınamadı veya doğrulanamadı. Aynı ağda olduğunuzu ve göndericinin açık olduğunu kontrol et.'
  }finally{
    clearTimeout(timeout);button.disabled=false;button.innerHTML=label
  }
}
if(key){
  page(`<span class="big-icon">${icon(key[2]?'LockKeyhole':'ArrowDownLeft',33)}</span>
  <div class="center"><h1>Seninle bir içerik paylaşıldı</h1><p>İçerik açıldığında bir kullanım hakkı harcanır.</p></div>
  <form class="stack compact" autocomplete="off">
  ${key[2]?`<label for="pin">Göndericinin PIN’i</label><input id="pin" type="password" inputmode="numeric" maxlength="8" placeholder="4–8 rakam" autocomplete="off">`:''}
  <button type="submit" data-act="open" class="btn primary full big">${icon('ArrowDownLeft')} İçeriği aç</button>
  <p id="notice" role="alert"></p></form>
  ${hint('Wifi','Göndericiyle aynı yerel ağda kal. Bağlantıyı yalnızca kaynağına güveniyorsan aç.')}`)
  $('form').onsubmit=load
}else page(`<h2>${icon('Link2')} Bağlantı eksik</h2><p>Göndericinin paylaştığı tam bağlantıyı aç veya QR kodu tekrar tara.</p>`)
window.addEventListener('pagehide',clear)
window.addEventListener('hashchange',()=>location.reload())
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()})
