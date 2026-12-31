import {build} from 'esbuild'
import {readFileSync as read, mkdirSync, writeFileSync as write} from 'node:fs'
import {fileURLToPath} from 'node:url'
process.chdir(fileURLToPath(new URL('.',import.meta.url)))

const css=read('ui/style.css','utf8')
const fonts=['latin-ext','latin'].map(set=>{
  const bin=read(`node_modules/@fontsource-variable/manrope/files/manrope-${set}-wght-normal.woff2`)
  const range=set==='latin-ext'?'unicode-range:U+0100-024F,U+1E00-1EFF,U+20BA;':'unicode-range:U+0000-00FF,U+2000-206F,U+20AC,U+2122,U+2190-21FF,U+2212;'
  return `@font-face{font-family:Manrope;font-weight:200 800;font-display:swap;src:url(data:font/woff2;base64,${bin.toString('base64')}) format('woff2');${range}}`
}).join('')
const licenses=Object.keys(JSON.parse(read('package.json')).dependencies).map(dep=>{
  const text=dep==='qrcode-generator'
    ?read('node_modules/@noble/hashes/LICENSE','utf8').replace(/^Copyright.*$/m,'Copyright (c) 2009 Kazuhiko Arase')
    :read(`node_modules/${dep}/LICENSE`,'utf8')
  return `${dep}\n${text}`
}).join('\n\n')
mkdirSync('out',{recursive:true})
write('out/LICENSES.txt',licenses)
async function ui(which,entry,browser=false){
  const dir=`out/${which}`
  mkdirSync(dir,{recursive:true})
  const {outputFiles}=await build({
    entryPoints:[`ui/${entry}.js`],bundle:true,write:false,format:'iife',target:['chrome90','safari15'],
    minify:true,legalComments:'inline',charset:'utf8',define:{__LICENSES__:JSON.stringify(licenses)}
  })
  const policy=`default-src 'none'; base-uri 'none'; object-src 'none'; frame-src 'none'; form-action 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src blob:; connect-src ${browser?"'self'":"'none'"}`
  const html=`<!doctype html><html lang="tr"><head><meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
  <meta http-equiv="Content-Security-Policy" content="${policy}">
  <meta name="referrer" content="no-referrer"><title>BBK ${which}</title>
  <style>${fonts}${css}</style></head>
  <body data-product="${which}"><div id="app"></div><div id="overlay"></div><div id="toast" role="status" aria-live="polite"></div>
  <script>${outputFiles[0].text.replace(/<\/script/gi,'<\\/script')}</script></body></html>`
  const file=`${dir}/${browser?'viewer':'app'}.html`
  write(file,html)
  console.log(file,Math.ceil(Buffer.byteLength(html)/1024),'KiB')
}
await Promise.all([ui('Bridge','bridge'),ui('Bridge','viewer',true)])
