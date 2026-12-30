import {createInterface} from 'node:readline/promises'
import {Writable} from 'node:stream'
import {existsSync,writeFileSync,readFileSync} from 'node:fs'
import {dirname} from 'node:path'
import {fileURLToPath} from 'node:url'
process.chdir(dirname(fileURLToPath(import.meta.url)))
if(existsSync('.env')) {
  console.log('已有 .env。为保留你的设置，未覆盖文件。可直接运行 npm start，或在编辑器中修改 .env。')
} else if(!process.stdin.isTTY||!process.stdout.isTTY) {
  console.error('请在交互终端运行，或复制 .env.example 为 .env 后填写密钥。')
  process.exitCode=1
} else {
  let hidden=false
  const output=new Writable({write(chunk,enc,done){if(!hidden)process.stdout.write(chunk);done()}})
  const term=createInterface({input:process.stdin,output,terminal:true,historySize:0})
  term.on('SIGINT',()=>{term.close();console.log('\n已取消。');process.exit(130)})
  try{
    console.log('青禾 · 首次配置    此操作只创建本机 .env，不发起网络请求。')
    console.log('1  DeepSeek 官方接口   api.deepseek.com  /  deepseek-flash')
    console.log('2  自定义兼容服务    需提供接口地址与模型名')
    const answer=(await term.question('输入 1 或 2，回车默认 1  ')).trim()||'1'
    if(!['1','2'].includes(answer))throw Error('请选择 1 或 2，未写入配置。')
    const deep=answer==='1',field=deep?'DEEPSEEK_API_KEY':'API_KEY'
    let endpoint='',model=''
    if(!deep){
      endpoint=(await term.question('接口地址（不含 /chat/completions）  ')).trim().replace(/\/+$/,'')
      const url=URL.canParse(endpoint)?new URL(endpoint):null
      if(!url||url.username||url.password||url.search||url.hash||/['"`#\s]/.test(endpoint)||
        !(url.protocol==='https:'||(url.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(url.hostname))))
        throw Error('请提供不含凭据、参数或片段的 HTTPS 地址，本机服务可用 HTTP。')
      model=(await term.question('模型名  ')).trim()
      if(!model||/['"`#\s]/.test(model))throw Error('请检查模型名，未写入配置。')
    }
    process.stdout.write('请粘贴对应服务的密钥，按回车保存（输入不显示）  ')
    hidden=true
    const secret=(await term.question('')).trim()
    console.log()
    if(!/^[a-zA-Z0-9+\-._=\/:~]{6,1024}$/.test(secret))throw Error('密钥为空或包含不支持的字符，未写入。可手动编辑 .env。')
    const template=readFileSync('.env.example','utf8')
    const env=template.replace(/^PROVIDER=.*$/m,'PROVIDER='+(deep?'deepseek':'custom')).replace(new RegExp('^'+field+'=$','m'),field+'='+secret)
    const content=deep?env:env.replace(/^API_BASE=$/m,()=>'API_BASE='+endpoint).replace(/^MODEL=$/m,()=>'MODEL='+model)
    writeFileSync('.env',content,{mode:0o600,flag:'wx'})
    console.log('已保存至 .env。请运行 npm start 或在网页里重新检测。')
  } catch(e){
    console.error(e.code?'未能写入 .env，请确认目录权限和文件是否存在。':e.message)
    process.exitCode=1
  } finally {term.close()}
}
