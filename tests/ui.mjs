import {chromium} from 'playwright-core'
import {readFileSync,mkdirSync} from 'node:fs'
import {spawn,execFileSync} from 'node:child_process'
import {createInterface} from 'node:readline'
import {strict as assert} from 'node:assert'
import {createHash,randomBytes} from 'node:crypto'
import {fileURLToPath} from 'node:url'

process.chdir(fileURLToPath(new URL('..',import.meta.url)))
mkdirSync('out/checks',{recursive:true})
const chrome=process.env.CHROME||`${process.env.LOCALAPPDATA}/Google/Chrome/Application/chrome.exe`
const java=process.env.JAVA_HOME||'C:/Program Files/Android/Android Studio/jbr'
const browser=await chromium.launch({executablePath:chrome,headless:true})
const errors=[]
const children=[]
const sample="İş tamam — ğüşÖç ı 💚\n<a href='#'>metin</a> & x"
function channel(cmd,args=[]){
  const proc=spawn(cmd,args,{stdio:['pipe','pipe','inherit']})
  children.push(proc)
  const queue=[]
  createInterface({input:proc.stdout}).on('line',s=>{
    const [resolve,reject]=queue.shift()
    const data=JSON.parse(s)
    data.error?reject(new Error(data.error)):resolve(data.result)
  })
  proc.on('close',()=>{for(const [,reject] of queue)reject(new Error('Test runner stopped.'))})
  return (method,args={})=>new Promise((resolve,reject)=>{
    queue.push([resolve,reject]);proc.stdin.write(JSON.stringify({method,args})+'\n')
  })
}
const pc=channel('tests/dotnet/bin/Release/net10.0-windows10.0.19041.0/Test.exe')
const phone=channel(java+'/bin/java.exe',['-XX:ActiveProcessorCount=2','-cp','out/json.jar;out/interop','com.bbk.duo.Interop'])
const data=Buffer.from(sample).toString('base64')
const make=(endpoint,opts={})=>endpoint('create',{name:'Metin',data,type:'text',pin:'',limit:1,ttl:5,start:0,until:0,...opts})
function post(url,pin=''){
  const target=new URL(url)
  const secret=target.hash.slice(6).split('.')[0]
  const lookup=createHash('sha256').update(`bbk1|${secret}|${pin}`).digest('base64url')
  return fetch(`${target.origin}/v1/get/${lookup}`,{method:'POST',headers:{'X-BBK':'1'}}).then(async r=>{await r.arrayBuffer();return r.status})
}
async function newPage(width,height){
  const p=await browser.newPage({viewport:{width,height},acceptDownloads:true})
  p.setDefaultTimeout(5000)
  p.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
  p.on('console',m=>{if(m.type()==='error'&&!m.text().includes('Failed to load resource'))errors.push(m.text().slice(0,160))})
  return p
}
const act=a=>`[data-act="${a}"]`
const nav=a=>`nav [data-page="${a}"]`
async function widthOK(page){
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'horizontal overflow')
}
async function screenshot(page,name){
  await page.evaluate(()=>document.fonts.ready)
  await widthOK(page)
  await page.screenshot({path:`out/checks/${name}.png`})
}
async function protocol(send,recv,platform){
  const pin='0135'
  const item=await make(send,{pin})
  const index=await fetch(item.url)
  assert.equal(index.status,200)
  assert.match(await index.text(),/BBK Bridge/)
  await assert.rejects(recv('load',{url:item.url,pin:'9999'}),/PIN/)
  assert.equal((await send('list'))[0].used,0)
  const got=await recv('load',{url:item.url,pin})
  assert.equal(got.data,data)
  await assert.rejects(recv('load',{url:item.url,pin}),/PIN/)
  const payload=randomBytes(133777).toString('base64')
  const name='İstanbul özet ğ.txt'
  const file=await make(send,{type:'file',name,data:payload,limit:3})
  assert.deepEqual(await recv('load',{url:file.url,pin:''}),{name,type:'file',data:payload})
  assert.equal(await post(file.url),200)
  assert.equal(await post(file.url),200)
  assert.equal(await post(file.url),410)
  const once=await make(send)
  const race=await Promise.all(Array.from({length:6},()=>post(once.url)))
  assert.equal(race.filter(x=>x===200).length,1)
  assert.equal(race.filter(x=>x===410).length,5)
  const later=await make(send,{start:Date.now()+60000})
  assert.equal(await post(later.url),425)
  assert.equal((await send('list'))[0].used,0)
  await send('revoke',{id:later.id})
  assert.equal(await post(later.url),410)
  await assert.rejects(make(send,{until:Date.now()-100}))
  await assert.rejects(make(send,{limit:101}))
  await assert.rejects(make(send,{pin:'bad'}))
  const until=Date.now()+1250
  const delayed=await make(send,{start:until})
  const expire=await make(send,{until})
  await send('clear')
  assert.equal((await send('list')).length,2)
  const page=await newPage(390,844)
  const viewer=await make(send,{pin})
  await page.goto(viewer.url)
  await screenshot(page,platform+'-viewer')
  await page.fill('#pin','1111')
  await page.click(act('open'))
  await page.waitForSelector('#notice:not(:empty)')
  await page.fill('#pin',pin)
  await page.click(act('open'))
  assert.equal(await page.inputValue('#output'),sample)
  assert(!page.url().includes('bbk1'))
  await page.click(act('clear'))
  assert.equal(await page.locator('#output').count(),0)
  await page.goto('about:blank')
  const other=await make(send,{type:'file',name,data:payload})
  await page.goto(other.url)
  await page.click(act('open'))
  const [download]=await Promise.all([page.waitForEvent('download'),page.click('#download')])
  assert.equal(download.suggestedFilename(),name)
  assert.equal(readFileSync(await download.path()).toString('base64'),payload)
  await page.close()
  // Drive a different operation while the short-lived link is open.
  const burst=await make(send,{limit:0})
  for(let i=0;i<3;i++)assert.equal(await post(burst.url),200)
  await send('revoke',{id:burst.id})
  if(Date.now()<until)await new Promise(resolve=>setTimeout(resolve,until-Date.now()+40))
  assert.equal(await post(expire.url),410)
  assert.equal(await post(delayed.url),200)
  await send('clear')
  console.log(platform,'OK: preview, PIN, text, binary, 6 simultaneous opens, schedule, revoke, expiry, limits, browser download.')
}

async function gui(app,width,height){
  const page=await newPage(width,height)
  const mobile=width<600
  const channel=mobile?phone:pc
  const platform=mobile?'android':'win'
  const name=app+width
  let link=''
  await page.route('https://app.bbk.invalid/**',route=>route.fulfill({contentType:'text/html; charset=utf-8',body:readFileSync(`out/${app}/app.html`)}))
  await page.exposeFunction('__bbk',async input=>{
    const {method,id,args}=JSON.parse(input)
    try{
      let result
      if(method==='init')result={platform,label:'BBK · Test',addresses:{'192.168.1.18':'Wi-Fi','127.0.0.1':'Bu cihaz'}}
      else if(method==='create'){
        result=await make(channel,{...args,name:'Metin',data:Buffer.from(args.text).toString('base64')})
        link=result.url
      }else if(method==='load'){
        const r=await channel(method,args)
        result={...r,size:Buffer.from(r.data,'base64').length,text:Buffer.from(r.data,'base64').toString()}
      }else if(method==='paste')result=link
      else if(['wake','copy','forget','settings'].includes(method))result=true
      else result=await channel(method,args)
      return {id,result}
    }catch(e){return {id,error:e.message}}
  })
  await page.addInitScript(()=>{window.BBKNative={postMessage:msg=>window.__bbk(msg).then(o=>window.nativeReply(o))}})
  await page.goto('https://app.bbk.invalid/')
  await page.waitForSelector('.composer')
  await screenshot(page,name)
  if(app==='Bridge'){
    await page.click(act('text-mode'))
    await page.fill('#text',sample)
    await page.selectOption('#schedule','plan')
    assert(await page.isVisible('#from'))
    await page.selectOption('#schedule','now')
    await page.selectOption('#ttl','-1')
    assert(await page.isVisible('#to'))
    await page.selectOption('#ttl','15')
    await page.selectOption('#limit','-1')
    await page.fill('#count','1')
    await page.click('label:has(#lock) i')
    await page.fill('#pin','0123')
    await page.click(act('create'))
    await page.waitForSelector('.qr svg')
    assert.equal(await page.inputValue('.modal .link-bar input'),link)
    const qrPath=`out/checks/${name}-qr.png`
    await page.locator('.qr').screenshot({path:qrPath})
    const decoded=execFileSync('python',['-I','-B','-c',`from PIL import Image;import zxingcpp;print(zxingcpp.read_barcode(Image.open('${qrPath}')).text)`],{encoding:'utf8'}).trim()
    assert(decoded===link,'QR is not equivalent to link')
    await page.click(act('close'))
    await page.click(nav('receive'))
    await page.click(act('paste-link'))
    await page.fill('#recvPin','0123')
    await page.click(act('load'))
    assert.equal(await page.inputValue('#read'),sample)
    await page.click(act('forget'))
    await page.click(nav('history'))
    await page.waitForSelector('.status.used')
    await page.click(act('clear-shares'))
    await page.waitForSelector('#shares .empty')
  }
  await page.click(nav('settings'))
  assert.equal(await page.locator('.theme').count(),6)
  await page.click('[data-key="ice"]')
  await page.click('label:has(#large) i')
  await screenshot(page,name+'-settings')
  await page.reload()
  await page.waitForSelector('#main')
  assert.equal(await page.getAttribute('html','data-theme'),'ice')
  assert(await page.evaluate(()=>document.documentElement.classList.contains('large')))
  await widthOK(page)
  await page.close()
  console.log(name,'OK: UI, options, navigation, theme persistence.')
}
try{
  await Promise.all([protocol(pc,phone,'pc'),protocol(phone,pc,'android')])
  for(const [width,height] of [[1190,790],[390,844]]){
    await gui('Bridge',width,height)
  }
  assert.deepEqual(errors,[])
  console.log('Passed.')
}finally{
  for(const p of children)p.stdin.end()
  await browser.close()
}
