import {createServer} from 'node:http'
import {readFile} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {dirname} from 'node:path'
import {config,analyze} from './model.mjs'
process.chdir(dirname(fileURLToPath(import.meta.url)))
const {port}=config()
const types={html:'text/html',mjs:'text/javascript',css:'text/css',png:'image/png',svg:'image/svg+xml',csv:'text/csv'}
const host='127.0.0.1'
const addr=`http://${host}:${port}`
const origins=new Set([addr,`http://localhost:${port}`])
const samples=['tasks','chat-a','chat-b']
const app=createServer(async (req,res)=>{
  function send(status,v,mime='application/json') {
    res.writeHead(status,{'Content-Type':mime+'; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'self'; base-uri 'none'; frame-ancestors 'none'; object-src 'none'; form-action 'none'"})
    res.end(Buffer.isBuffer(v)?v:JSON.stringify(v))
  }
  if(!origins.has('http://'+req.headers.host)||(req.headers.origin&&!origins.has(req.headers.origin)))return send(403,{error:'仅可从本机页面访问。'})
  const path=req.url.split('?')[0]
  if(req.method==='GET'){
    if(path==='/api/status'){
      const {model,version,key,base}=config()
      let provider=''
      try{provider=new URL(base).host}catch{}
      return send(200,{model,version,provider,ready:!!key})
    }
    const sample=path.match(/^\/examples\/([012])$/)
    let file=path==='/'?'public/index.html':'public'+path
    if(sample) file='examples/'+samples[Number(sample[1])]+'.csv'
    else if(!/^public\/(?:assets\/plates\/)?[a-z0-9-]+\.(html|css|svg|png|mjs)$/.test(file)) return send(404,{})
    try{return send(200,await readFile(file),types[file.split('.').at(-1)])}catch{return send(404,{})}
  }
  if(req.method!=='POST'||path!=='/api/analyze'||!origins.has(req.headers.origin)||!req.headers['content-type']?.startsWith('application/json'))return send(403,{})
  const abort=new AbortController()
  res.on('close',()=>{ if(!res.writableEnded) abort.abort() })
  let size=0,buf=[]
  for await (const b of req) {
    if((size+=b.length)>2_000_000)return send(413,{error:'本批内容过大，请拆分后重试。'})
    buf.push(b)
  }
  let data
  try{data=JSON.parse(Buffer.concat(buf).toString())}catch{return send(400,{error:'请求格式不正确。'})}
  try{send(200,await analyze(data,config(),abort.signal))}
  catch(e){if(!res.destroyed)send(422,{error:e.message})}
})
app.on('error',err=>{console.error(err.code==='EADDRINUSE'?'端口已占用，请打开现有页面或调整 PORT。':'无法启动本地服务。');process.exitCode=1})
app.listen(port,host,()=>console.log('青禾已启动  '+addr+'   按 Ctrl+C 退出'))
