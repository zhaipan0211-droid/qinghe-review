import {icon as I} from './icons.mjs'
import {TASK,CHAT,FIELDS,readCSV,csv,start,restore,report,issues,commit,splitBatch,context,propose,validateRows} from './core.mjs'
const $=s=>document.querySelector(s)
const app=$('#app'), dialog=$('#dialog')
const h=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const empty=()=>({page:0,book:null,incoming:null,taskName:'',chatName:'',draft:null,tab:'tasks',sel:0,focused:'',log:[]})
const key='qinghe.workspace.1'
let s=empty(),error='',toastTimer,controller,loading=false,status={},timer,undo=[],storageWarn=false
let snapshot=null
try{
  snapshot=localStorage.getItem(key)
  const last=JSON.parse(snapshot)
  if(last?.book) last.book=restore(JSON.stringify(last.book))
  if(last?.incoming) validateRows(last.incoming,CHAT)
  if(last?.incoming&&last.book) splitBatch(last.book,last.incoming)
  if(last) s=last
}catch{error='上次的本地数据无法读取，请重新导入导出的 JSON。'}
const button=(act,label,icon='',style='',attr='')=>`<button type="button" data-act="${act}" class="${style}" ${attr}>${icon?I(icon):''}${label}</button>`
const back=()=>button('close','取消')
const wrap=(v)=>`<span class="break">${h(v)}</span>`
const count=(n,l)=>`<strong>${n}</strong> ${l}`
const msg=(txt,icon='Info')=>`<p class="notice">${I(icon)}<span>${txt}</span></p>`
const busy=()=>controller||loading
function toast(text){
  const box=$('#toast');box.textContent=text;box.classList.add('show')
  clearTimeout(toastTimer);toastTimer=setTimeout(()=>box.classList.remove('show'),3200)
}
// 同一浏览器可能同时打开两页。覆盖前比较本页上次读取或写入的版本。
function changedElsewhere(){
  try{if(localStorage.getItem(key)===snapshot)return false}
  catch{return false}
  controller?.abort()
  modal('其他标签页已更新工作区',
    '<p>为保留其他页面的最新进度，本页已停止写入。重新载入会放弃本页尚未保存的内容。</p>'+
    (s.book?'<p>需要保留本页已确认的任务时，可以先下载副本。未确认的决定不在副本中。</p>':''),
    (s.book?button('export:json','下载本页任务表','Download'):'')+button('reload','载入最新进度','','primary'))
  return true
}
function persist(){
  if(changedElsewhere())return false
  try {
    const content=JSON.stringify(s)
    localStorage.setItem(key,content)
    snapshot=content;storageWarn=false;return true
  }
  catch {
    storageWarn=true
    if(s.page!==2)toast('浏览器未能保存当前进度，刷新会丢失更改。')
    return false
  }
}
function modal(title,content,actions='',wide=false){
  dialog.className=wide?'wide':''
  dialog.innerHTML=`<div class="modalTitle"><h2 id="modalTitle">${title}</h2>${button('close','','X','bare','aria-label="关闭"')}</div>
    <div class="body">${content}</div>${actions?`<footer>${actions}</footer>`:''}`
  if(!dialog.open)dialog.showModal()
  dialog.querySelector('.body').scrollTop=0
  dialog.querySelector('textarea,input')?.focus()
}
async function serverStatus(){
  try {const r=await fetch('/api/status'); if(!r.ok)throw Error(); status=await r.json()}
  catch{status={offline:true}}
  return status
}
function header(){
  const nav=['导入资料','核对建议','保存结果']
  return `<header><div class="topbar">
    <div class="brand"><img src="/brand.svg" alt="">青禾</div>
    <nav aria-label="操作流程">${nav.map((t,i)=>`${i?I('ArrowRight'):''}<span ${s.page===i?'aria-current="step"':''}>${i<s.page?I('Check'):''}${t}</span>`).join('')}</nav>
    <div class="tools">${button('settings','<i></i>本地运行','','bare local','aria-label="本地运行与模型配置" title="查看模型配置"')}${button('help','<span>使用指南</span>','CircleHelp','bare','aria-label="使用指南"')}</div>
  </div></header>`
}
function table(rows,cols) {
 return `<div class="scroll" tabindex="0"><table class="${cols===TASK?'tasks':'messages'}"><thead><tr>${cols.map(k=>`<th>${k}</th>`).join('')}</tr></thead><tbody>${rows.map(r=>`<tr>${cols.map(k=>`<td data-label="${k}">${h(r[k])||'—'}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`
}
function drop(id){
 const task=id==='task',rows=task?s.book?.tasks:s.incoming,fmt=task?'CSV / JSON':'CSV'
 const text=task?'任务表':'聊天记录',name=task?s.taskName:s.chatName
 return `<section class="zone ${rows?'filled':''}" data-kind="${id}">
 <button class="pick" data-act="pick:${id}" ${busy()?'disabled':''} aria-label="${rows?'替换':'上传'}${text}">
 <img class="art ${id}" src="/assets/plates/${task?'file':'chat'}.png" alt="" draggable="false">
 <strong>${text}</strong>${rows?`<span class="fileName">${h(name)}</span><small>${I('CircleCheck')}已读取 ${rows.length} ${task?'项任务':'条记录'} · 点击替换</small>`:`<span>${I('Upload')}拖放文件或点击选择</span><small>${fmt}</small>`}</button>
 ${rows&&!busy()?button('remove:'+id,'','X','bare remove',`aria-label="移除${text}" title="移除${text}"`):''}</section>`
}
function ingest(){
 const loaded=s.book||s.incoming
 const known=s.book?.batches.length
 const problem=s.importProblem
 let split
 if(s.book&&s.incoming)split=splitBatch(s.book,s.incoming)
 const dup=split&&!split.fresh.length
 const at=s.tab==='tasks'&&s.book||!s.incoming
 return `<main class="home ${loaded?'loaded':''}">
 <section class="hero"><img class="leaf" src="/assets/plates/leaf.png" alt="">
 <div><h1>${known?'继续更新任务表':'从聊天中更新任务表'}</h1>
 <p>${known?`已保留 ${known} 批确认记录和 ${s.book.open.length} 个待核实问题。`:'上传任务表和聊天记录，逐项核对 AI 建议后再写入。'}</p></div></section>
 <div class="zones">${drop('task')}${drop('chat')}</div>
 ${error||problem?`<div class="error" role="alert">${I('CircleAlert')}<span>${h(error||problem.message)}</span>${problem?button('keepInput','沿用原文件','','mini'):button('hideError','','X','bare','aria-label="关闭提示"')}</div>`:''}
 ${split?.skipped.length?msg(`已跳过 ${split.skipped.length} 条重复记录，${dup?'没有新增内容。已保存的任务和决定保持不变。':`只分析 ${split.fresh.length} 条新记录。`}`,'CircleCheck'):''}
 <div class="actions">
 <div class="row">
 ${button('sample',known?'载入 B 批示例':'载入示例','FileText','example',busy()?'disabled':'')}
 ${loaded&&!busy()?button('reset','重置','RotateCcw','bare mini'):''}
 ${known&&!busy()?button('result','已保存结果','History','bare mini'):''}
 </div>
 ${controller?button('cancel','分析中 <span id="elapsed">0s</span> · 取消','RefreshCw','primary analyze running'):dup?button('result','查看已保存结果','ArrowRight','primary analyze reverse'):button('analyze',problem?'请先确认文件':'开始分析','ArrowUpRight','primary analyze reverse',loading||problem?'disabled':'')}
 </div>
 ${loaded?`<section class="panel preview"><div class="row tabs">
 ${s.book?button('tab:tasks','任务表 · '+s.book.tasks.length,'FileSpreadsheet',at?'active':'bare'):''}
 ${s.incoming?button('tab:chats','聊天记录 · '+s.incoming.length,'MessageSquare',!at?'active':'bare'):''}
 ${button('settings',h(status.model||'模型配置')+' · '+(status.ready?'已配置':'待配置'),'Settings','bare mini right')}
 </div>${at?table(s.book.tasks,TASK):table(s.incoming,CHAT)}
 <p class="policy">${I('ShieldCheck')}点击分析时，任务、新聊天、待核实问题与上批摘要、决定和交接备注将发送至 ${h(status.provider||'配置的模型服务')}。草稿仅存于本浏览器。</p></section>`:''}</main>`
}
function render(top=false){
 const focused=document.activeElement?.dataset?.act
 const oldTop=$('.work')?.scrollTop || 0
 const side=$('.queueList'), x=side?.scrollLeft||0, y=side?.scrollTop||0
 app.innerHTML=header()+(storageWarn&&s.page!==2?msg('浏览器未能保存当前进度，刷新会丢失更改。','TriangleAlert'):'')+[ingest,reviewPage,resultPage][s.page]()
 $('.queueList')?.scrollTo(x,y)
 if(!top) $('.work')?.scrollTo(0,oldTop)
 if(top)window.scrollTo({top:0,behavior:'instant'})
 else if(focused) app.querySelector(`[data-act="${CSS.escape(focused)}"]`)?.focus({preventScroll:true})
}
function save(top=false){persist();render(top)}
function confirmReplace(fn,desc){
 modal('替换当前资料？',`<p>${desc}已有下载文件不受影响。</p>`,back()+button('replace','确认替换','','primary'))
 dialog.querySelector('[data-act="replace"]').onclick=()=>{if(!changedElsewhere()){dialog.close();fn()}}
}
function importFailed(id,message){
 loading=false
 const prev=id==='task'?s.taskName:s.chatName
 if(prev){
   s.importProblem={id,message:'替换失败。'+message+' 当前仍是「'+prev+'」，请重选或确认沿用。'}
   error='';persist()
 }else error=message
 render()
 $('.error')?.scrollIntoView({block:'nearest'})
}
function importInputs(input,mode){
 if(busy()||changedElsewhere())return
 error=''
 let id=input[0].id
 try{
   let next={...s}
   for(const row of input){
     const {name,content}=row
     id=row.id
     if(next.importProblem?.id===id)delete next.importProblem
     if(id==='task'){
       next.book=name.toLowerCase().endsWith('.json')?restore(content):start(readCSV(content,TASK))
       next.taskName=name;next.tab='tasks';next.log=[]
       if(mode==='sample'){next.incoming=null;next.chatName=''}
     }else {
       next.incoming=readCSV(content,CHAT);next.chatName=name;next.tab='chats'
     }
   }
   if(next.book&&next.incoming) {
      const b=splitBatch(next.book,next.incoming)
      if(b.skipped.length)next.log=[...next.log,{file:next.chatName,time:new Date().toISOString(),skipped:b.skipped,fresh:b.fresh.length}]
   }
   s=next;save()
 }catch(e){importFailed(id,e.message)}
}
async function files(id,file){
 if(!file || busy() || changedElsewhere())return
 if(!file.name.match(id==='task'?/\.(csv|json)$/i:/\.csv$/i))return importFailed(id,'文件类型不符，请按上传区标注选择文件。')
 if(file.size>15*1024*1024)return importFailed(id,'文件超过 15 MB，请拆分后再上传。')
 const row={id,name:file.name}
 loading=true;render()
 try{row.content=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer())}
 catch{return importFailed(id,'文件读取失败，请选择 UTF-8 编码文件。')}
 loading=false;render()
 const apply=()=>importInputs([row])
 if(id==='task'&&s.book?.batches.length)confirmReplace(apply,'载入新任务表前，请确认已下载上次的完整任务表。')
 else apply()
}
async function sample(){
 const b=s.book?.batches.length
 const set=b?[2]:[0,1]
 loading=true;render()
 try{
  const input=await Promise.all(set.map(async i=>{
    const r=await fetch('/examples/'+i)
    if(!r.ok)throw Error('示例暂时无法读取，请检查本机服务。')
    return {id:i?'chat':'task',name:['tasks.csv','chat-a.csv','chat-b.csv'][i],content:await r.text()}
  }))
  loading=false;render()
  const run=()=>importInputs(input,'sample')
  if(s.incoming||(!b&&s.book))confirmReplace(run,b?'将用示例 B 替换当前聊天记录。':'将载入示例任务和第一批聊天。')
  else run()
 }catch(e){importFailed('chat',e.message)}
}
async function run(){
 if(busy()||s.importProblem||changedElsewhere())return
 if(!s.book||!s.incoming){
  error='请先上传'+(!s.book&&!s.incoming?'任务表和聊天记录':s.book?'聊天记录':'任务表')+'，也可以载入示例。'
  render();$('.zone:not(.filled) .pick')?.focus();return
 }
 const {fresh}=splitBatch(s.book,s.incoming)
 if(!fresh.length)return
 const ac=controller=new AbortController(),t=Date.now()
 error='';render()
 timer=setInterval(()=>{if($('#elapsed'))$('#elapsed').textContent=Math.floor((Date.now()-t)/1000)+'s'},500)
 try{
  const cfg=await serverStatus()
  if(ac.signal.aborted||changedElsewhere())return
  if(!cfg.ready&&!cfg.offline){settings();return}
  const ctx=context(s.book,fresh)
  const res=await fetch('/api/analyze',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(ctx),signal:ac.signal})
  const payload=await res.json()
  if(ac.signal.aborted||changedElsewhere())return
  if(!res.ok) throw Error(payload.error||'分析失败，请重试。')
  const review=propose(s.book,fresh,payload.answer)
  s.draft={name:s.chatName,messages:fresh,review,resolved:[],meta:payload.meta}
  s.page=1;s.focused='';s.sel=queue().findIndex(t=>t.groups.some(g=>g.changes.length))
  if(s.sel<0)s.sel=0
  undo=[];persist()
 }catch(e){
   if(ac.signal.aborted)toast('已取消，已确认的清单未变。')
   else error=e instanceof TypeError?'无法连接本机服务，请确认服务已启动。':e.message
 }finally{
  controller=null;clearInterval(timer);render(s.page===1)
  if(error)$('.error')?.scrollIntoView({block:'center'})
 }
}

// 任务列表和证据
function queue(){
 const groups=s.draft.review
 const q=s.book.tasks.map(t=>({id:t.编号,title:t.工作项,task:t,groups:groups.filter(g=>g.task===t.编号)}))
 if(groups.some(g=>!g.task)||s.book.open.some(i=>!i.task)) q.push({id:'',title:'未关联记录',groups:groups.filter(g=>!g.task)})
 return q
}
function allChanges(){return s.draft.review.flatMap(g=>g.changes)}
function counts(){
 const all=allChanges()
 return {left:all.filter(c=>!c.action).length,writes:all.filter(c=>c.action&&c.final!==c.before).length,total:all.length}
}
const fieldIcons={责任人:'UserRound',截止日:'CalendarDays',当前安排:'Layers',验收条件:'ListChecks',工作项:'FileText'}
function citation(m,focus=false){
 return `<article class="quote ${focus?'linked':''}"><div class="row"><b>${h(m.编号)}</b><strong>${h(m.来源||'来源未知')}</strong></div><time>${h(m.时间)}</time><p>${h(m.内容)}</p></article>`
}
function detail(c,n,active){
 const isActive=n===active, changed=c.action==='修改'
 const refs=s.draft.messages.filter(m=>c.refs.includes(m.编号))
 return `<div class="change ${isActive?'chosen':''}" id="entry-${n}">
   <button class="changeTitle bare" data-act="focus:${n}" aria-expanded="${isActive}">
   <span>${I(fieldIcons[c.field])}${c.field}</span>
   <div class="diff"><del>${h(c.before)||'空白'}</del>${I('ArrowRight')}<ins class="${c.action==='否决'?'rejected':''}">${h(changed?c.final:c.value)}</ins></div>
   <small class="${c.action?'green':''}">${c.action?'已'+c.action:'待核对'} ${I('ChevronDown')}</small></button>
   ${isActive?`<div class="changeContent"><p>${h(c.why)}</p><div class="refs">${refs.map(m=>button('ref:'+s.draft.messages.indexOf(m),h(m.编号),'MessageSquare','tag')).join('')}</div>
   <div class="inlineEvidence">${refs.map(m=>citation(m,true)).join('')}</div>
   ${changed?msg('原建议　'+h(c.value)):''}
   ${c.action?msg(h(c.reason),'Check'):''}
   <div class="row controls">
   ${c.action?button('undoOne:'+n,'撤回','Undo2','bare'):''}
   ${button('accept:'+n,'采纳','Check','primary')}
   ${button('edit:'+n,'修改','PenLine')}
   ${button('reject:'+n,'否决','X')}</div></div>`:''}
 </div>`
}
function reviewPage(){
 const q=queue(), current=q[s.sel]||q[0], groups=current.groups
 const fields=allChanges(), changes=groups.flatMap(g=>g.changes)
 const active=changes.find(c=>String(fields.indexOf(c))===s.focused) || changes.find(c=>!c.action) || changes[0]
 const refs=new Set(groups.flatMap(g=>g.refs))
 const related=s.draft.messages.filter(m=>refs.has(m.编号))
 const selected=active?.refs||[]
 related.sort((a,b)=>Number(selected.includes(b.编号))-Number(selected.includes(a.编号)))
 const {left,writes,total}=counts()
 const unchanged=FIELDS.filter(k=>k!=='工作项'&&!changes.some(c=>c.field===k))
 return `<div class="review">
  <aside class="queue"><div class="sectionHead"><h2>${I('ListChecks')}任务清单</h2><small>${s.book.tasks.length} 项</small></div>
  <div class="queueList">${q.map((t,i)=>{
    const arr=t.groups.flatMap(g=>g.changes)
    const n=arr.filter(c=>!c.action).length
    const qs=t.groups.flatMap(g=>g.questions).length+s.book.open.filter(q=>q.task===t.id&&!s.draft.resolved.includes(q.id)).length
    return `<button data-act="task:${i}" class="navTask ${i===s.sel?'selected':''}" ${i===s.sel?'aria-current="true"':''}>
    <span>${t.id?h(t.id):I('Link2')} <small class="${n?'green':qs?'amber':''}">${n?n+' 处待核对':arr.length?'已处理':qs?'待核实':'无变更'}</small></span><strong>${h(t.title)}</strong></button>`
  }).join('')}</div>
  <div class="queueFoot">${button('original','原任务表','FileSpreadsheet','bare')}${button('restart','返回导入','ArrowLeft','bare')}</div></aside>
  <main class="work"><div class="row wrap"><span class="badge">${h(current.id||'未关联')}</span><small>${h(s.draft.meta.model)} · ${h(s.draft.meta.version)}</small>${button('sources','全部记录','MessageSquare','bare mini right mobileSource')}</div>
  <h1>${h(current.title)}</h1>
  ${groups.map(g=>`<p class="summary">${h(g.summary)}</p>`).join('')}
  ${!changes.length?msg(current.id?'没有需要写入的字段，原安排将保留。':'此处仅保留线索，不会创建任务。','ShieldCheck'):''}
  ${changes.map(c=>detail(c,fields.indexOf(c),fields.indexOf(active))).join('')}
  ${!changes.length?`<div class="inlineEvidence">${related.map(m=>citation(m)).join('')}</div>`:''}
  ${groups.flatMap(g=>g.questions).filter(t=>!s.book.open.some(q=>q.task===current.id&&q.text===t)).map(t=>`<div class="question">${I('CircleHelp')}<div><b>待核实</b><p>${h(t)}</p></div></div>`).join('')}
  ${current.task&&unchanged.length?`<div class="preserved"><h3>${I('LockKeyhole')}保持原样</h3>${unchanged.map(f=>`<div><span>${f}</span>${wrap(current.task[f]||'空白')}</div>`).join('')}</div>`:''}
  ${s.book.open.filter(it=>it.task===current.id).map(issueRow).join('')}
  ${groups.length?button('note:'+s.draft.review.indexOf(groups[0]),groups[0].note?'修改交接备注':'添加交接备注','PenLine','bare mini note'):''}
  ${groups[0]?.note?msg(h(groups[0].note),'FileText'):''}
  <div class="endRow">${button('original','查看原表','FileSpreadsheet','bare mini')}${left?button('next','下一处待核对','ArrowRight','bare reverse mini'):''}</div></main>
  <aside class="evidence"><div class="sectionHead"><h2>${I('MessageSquare')}依据原话</h2>${button('sources','全部记录','','bare mini')}</div>
  ${related.map(m=>citation(m,selected.includes(m.编号))).join('')||msg('本批没有引用该任务的消息。')}
  </aside></div>
  <footer class="dock"><div class="row"><span class="progress">${count(total-left,'/ '+total)} 已核对</span><span>将写入 ${count(writes,'处')}</span>
  ${left?button('next',left+' 处待核对','ArrowRight','bare mini reverse'):''}</div>
  <div class="row">${button('restart','导入','ArrowLeft','mobileSource')}${button('stash','暂存','Save')}${button('preview','预览变更','ArrowRight','primary reverse')}</div></footer>`
}
function issueRow(item){
 const i=s.book.open.indexOf(item)
 return `<label class="old"><input type="checkbox" data-issue="${i}" ${s.draft.resolved.includes(item.id)?'checked':''}>
    <span>${h(item.text)}<small>${h(item.refs.join('、'))} · 勾选标记为已解决</small></span></label>`
}
function decision(n,action,final,reason) {
 const c=allChanges()[n]
 undo.push([n,{...c}])
 c.action=action;c.final=final;c.reason=reason
 const next=queue()[s.sel].groups.flatMap(g=>g.changes).find(k=>!k.action)
 s.focused=String(next?allChanges().indexOf(next):n)
 save()
 document.getElementById('entry-'+s.focused)?.scrollIntoView({block:'nearest',behavior:'smooth'})
 toast(action?`已${action}，确认前可撤回`:'已撤回')
}
function edit(n,reject=false){
 const c=allChanges()[n]
 modal(reject?'否决建议':'修改建议',`<h3>${h(c.field)}</h3>${msg('原值　'+h(c.before))}${msg('建议　'+h(c.value))}
   ${reject?'':`<label>将写入的内容<textarea id="newVal" rows="2" maxlength="3000">${h(c.action==='修改'?c.final:c.value)}</textarea></label>`}
   <label>处理理由<textarea id="reason" rows="2" placeholder="${reject?'为什么要保留原值？':'这次修改的依据是什么？'}" maxlength="1000">${c.action===(reject?'否决':'修改')?h(c.reason):''}</textarea></label>
   <p class="formError" role="alert"></p>`,back()+button('apply',reject?'否决并保留原值':'采纳修改','','primary'))
 dialog.querySelector('[data-act="apply"]').onclick=()=>{
  const val=reject?c.before:$('#newVal').value.trim(), reason=$('#reason').value.trim()
  if(!reject&&(!val||[c.value,c.before].includes(val)))return $('.formError').textContent='请填写新内容。保留原值可选否决，原建议不变可直接采纳。'
  if(!reason)return $('.formError').textContent='请补充处理理由，方便后续交接。'
  dialog.close();decision(n,reject?'否决':'修改',val,reason)
 }
}
function preview(){
 const {left,writes}=counts()
 const questions=issues(s.book,s.draft.review,s.draft.resolved)
 modal('确认前预览',`<p>将写入 ${count(writes,'处')}，保留全部 ${count(s.book.tasks.length,'项任务')}。</p>
  ${left?msg(`还有 ${left} 处建议未决定，处理后即可保存。`,'CircleAlert'):''}
  ${s.draft.review.map(g=>`<section class="decision"><h3>${h(g.task||'未关联')}　${h(s.book.tasks.find(t=>t.编号===g.task)?.工作项)}</h3>
   <p>${h(g.summary)}</p>${g.note?msg('交接备注　'+h(g.note)):''}${g.changes.map(c=>`<div><b>${h(c.field)} · ${c.action||'未决定'}</b>
   <p>${h(c.before)||'空白'} ${c.action&&c.action!=='否决'?' → '+h(c.final):'（保留原值）'}</p><small>${h(c.refs.join('、'))}　${h(c.reason)}</small></div>`).join('')||'<small>清单不变</small>'}</section>`).join('')}
  ${s.book.open.length?`<h3>上批遗留问题</h3>${s.book.open.map(issueRow).join('')}`:''}
  <h3>保存后待核实 · ${questions.length}</h3>${questions.map(q=>`<p>${h(q.task||'未关联')}　${h(q.text)}</p>`).join('')}`,
  button('close','返回核对')+(left?button('next','继续核对','ArrowRight','primary'):button('commit','确认并保存','Check','primary')),true)
}
function goNext(){
 const q=queue()
 const ordered=[s.sel,...q.map((_,i)=>(s.sel+i+1)%q.length)]
 for(const i of ordered){
   const c=q[i].groups.flatMap(g=>g.changes).find(k=>!k.action)
   if(!c)continue
   s.sel=i;s.focused=String(allChanges().indexOf(c));save()
   $('#entry-'+s.focused)?.scrollIntoView({block:'nearest'})
   return
 }
}
function resultPage(){
 const batch=s.book.batches.at(-1)
 const changes=batch.review.flatMap(g=>g.changes).filter(c=>c.final!==c.before)
 const pending=s.incoming&&splitBatch(s.book,s.incoming).fresh.length
 return `<main class="result"><div class="resultTitle"><span class="seal${storageWarn?' alert':''}">${I(storageWarn?'TriangleAlert':'Check')}</span><div>
 <h1>${storageWarn?'浏览器未能保存任务表':'任务表已保存'}</h1><p>${h(batch.name)} · ${batch.messages.length} 条记录 · 本批更新 ${changes.length} 处 · 共 ${s.book.open.length} 个待核实问题</p></div>
 ${storageWarn?button('retrySave','重试保存','RefreshCw','primary right'):button('continue',pending?'返回待分析文件':'继续下一批','ArrowRight','primary reverse right')}</div>
 ${storageWarn?'<div class="error" role="alert">本次确认的结果仅在当前页面。请立即下载完整任务表，刷新或关闭页面会丢失未保存的更改。</div>':''}
 <div class="downloads">
 ${button('export:json','<span>完整任务表<small>JSON · 下次继续核对</small></span>'+I('Download'),'FileJson','recommended')}
 ${button('export:csv','<span>任务简表<small>CSV · 六列清单</small></span>'+I('Download'),'FileSpreadsheet')}
 ${button('export:md','<span>变更说明<small>Markdown · 理由与依据</small></span>'+I('Download'),'FileText')}
 </div>
 ${storageWarn?'':msg('任务已保存在当前浏览器。更换设备或清空浏览器前，请下载完整任务表。','ShieldCheck')}
 <section class="panel"><div class="sectionHead"><h2>当前任务表</h2>${button('report','变更详情','History','bare mini')}</div>${table(s.book.tasks,TASK)}</section>
 <div class="resultNotes"><section><h2>待核实 · ${s.book.open.length}</h2>${s.book.open.map(q=>`<p><b>${h(q.task||'未关联')}</b> ${h(q.text)}　<small>${h(q.refs.join('、'))}</small></p>`).join('')||'<p>没有遗留问题。</p>'}</section>
 <section><h2>处理记录</h2>${s.book.batches.map((b,i)=>`<button class="history" data-act="history:${i}"><span>${h(b.name)}<small>${h(b.meta.model)} · ${h(b.meta.version)} · ${b.messages.length} 条</small></span>${I('ChevronRight')}</button>`).join('')}
 ${s.log.map(l=>`<small>${h(l.file)}　跳过 ${l.skipped.length} 条，新增 ${l.fresh} 条</small>`).join('')}</section></div>
 ${button('reset','重置工作区','RotateCcw','bare mini')}</main>`
}
function download(format,data,stem){
 const a=document.createElement('a')
 a.href=URL.createObjectURL(new Blob([data],{type:'application/octet-stream'}))
 a.download='青禾-'+stem+'-'+s.book.batches.length+'.'+format
 a.click();setTimeout(()=>URL.revokeObjectURL(a.href),4000)
}
function settings(){
 modal('本地运行与模型配置',`<dl>
 <dt>业务模型</dt><dd>${h(status.model||'—')}</dd>
 <dt>服务地址</dt><dd>${h(status.provider||'—')}</dd>
 <dt>提示词</dt><dd>${h(status.version||'—')}</dd>
 <dt>密钥状态</dt><dd>${status.offline?'本机服务未启动':status.ready?'已配置，分析时验证':'尚未配置'}</dd></dl>
 <p>在应用目录的 .env 文件中设置模型。修改后重新检测即可，密钥不会回传网页。</p>
 <details><summary>服务切换方法</summary><p>使用 DeepSeek 官方接口时，设 PROVIDER=deepseek 并填入 DEEPSEEK_API_KEY。使用兼容网关时，设 PROVIDER=custom 并配置 API_BASE、MODEL 和 API_KEY。</p></details>`,
 button('settings','重新检测','RefreshCw')+button('close','完成','','primary'))
}
function sources(){
 modal('本批原话',`<input type="search" id="search" placeholder="搜索编号、来源或关键词" aria-label="搜索原话"><div id="sourceList">${s.draft.messages.map(m=>citation(m)).join('')}</div>`)
 $('#search').oninput=()=>{const q=$('#search').value.trim().toLowerCase()
 $('#sourceList').innerHTML=s.draft.messages.filter(m=>Object.values(m).join(' ').toLowerCase().includes(q)).map(m=>citation(m)).join('')||msg('没有匹配的记录。')}
}
function guide(){
 modal('使用指南',`<h3>1　导入任务表和聊天记录</h3><p>选择 UTF-8 CSV 或上次导出的完整 JSON。点击“载入示例”可直接读取初始任务表与 A 批记录。点击分析才会调用模型。</p>
 <h3>2　逐项检查依据</h3><p>打开建议查看原话，选择采纳、修改或否决。切换任务不会丢失决定。暂存保留本机进度，确认前任务表不变。</p>
 <h3>3　保存并继续</h3><p>预览后确认，下载完整任务表。继续下一批时只需选新聊天。重复内容会跳过，编号相同但内容不一致时会提示冲突。</p>
 <details><summary>文件表头与隐私</summary><p>任务表　${TASK.join('、')}</p><p>聊天记录　${CHAT.join('、')}</p><p>请使用有权发送给所选模型的资料。共享电脑上用完后下载结果并重置。本浏览器的本地存储不跨设备同步。</p></details>`,
 button('settings','模型配置','Settings')+button('close','知道了','','primary'))
}
function clearTask(){
 if(s.importProblem?.id==='task')delete s.importProblem
 s.book=null;s.taskName='';s.log=[];error='';save()
}
function act(cmd,param){
 const n=Number(param)
 if(cmd==='reload'){location.reload();return}
 if(busy()&&!['cancel','help','settings','close'].includes(cmd))return
 if(!['cancel','help','settings','close','export','report','history','original','sources','ref'].includes(cmd)&&changedElsewhere())return
 switch(cmd){
  case 'close':dialog.close();break
  case 'settings':serverStatus().then(settings);break
  case 'help':guide();break
  case 'hideError':error='';render();break
  case 'keepInput':delete s.importProblem;error='';save();break
  case 'pick':$('#'+param+'File').click();break
  case 'sample':sample();break
  case 'tab':s.tab=param;render();break
  case 'remove':if(param==='task'){
   if(s.book.batches.length)confirmReplace(clearTask,'移除完整任务表也会清除本页的处理记录。')
   else clearTask()
  }else{if(s.importProblem?.id==='chat')delete s.importProblem;s.incoming=null;s.chatName='';error='';save()}break
  case 'reset':modal('重置工作区？','<p>这会清除本浏览器里的任务和决定。重置前请下载完整任务表，已经下载的文件不受影响。</p>',back()+button('clear','确认重置','','danger'));break
  case 'clear':
   dialog.close()
   try{localStorage.removeItem(key);snapshot=null;storageWarn=false}
   catch{toast('浏览器禁止清除存储，请检查浏览器设置。');break}
   s=empty();error='';undo=[];render(true);break
  case 'analyze':run();break
  case 'cancel':controller?.abort();break
  case 'restart':modal('返回导入页？','<p>将放弃本次未保存的建议，保留已经确认的任务表和上传文件。想稍后继续，请改用暂存。</p>',back()+button('discard','放弃本次建议','','danger'));break
  case 'discard':dialog.close();s.page=0;s.draft=null;save(true);break
  case 'task':s.sel=n;s.focused='';save(true);$('.selected')?.scrollIntoView({inline:'nearest',block:'nearest'});break
  case 'focus':s.focused=param;save();break
  case 'ref':modal('聊天原文',citation(s.draft.messages[n],true),button('sources','所有记录')+button('close','返回核对','','primary'));break
  case 'sources':sources();break
  case 'note':{
   const g=s.draft.review[n]
   modal('交接备注',`<label>写入变更说明，任务表字段保持原样<textarea id="note" maxlength="1500" rows="4" placeholder="补充原话中的约束、提醒或待办…">${h(g.note)}</textarea></label><small>下批分析时，备注会随本批决定提供给模型。</small>`,back()+button('keepNote','保存备注','','primary'))
   dialog.querySelector('[data-act="keepNote"]').onclick=()=>{g.note=$('#note').value.trim();dialog.close();save();toast('已加入本批草稿')}
   break
  }
  case 'original':modal('当前已确认任务表',table(s.book.tasks,TASK),button('export:json','下载完整任务表','Download'),true);break
  case 'accept':{const c=allChanges()[n];decision(n,'采纳',c.value,'核对 '+c.refs.join('、')+' 后采纳。'+c.why);break}
  case 'undoOne':decision(n,'',allChanges()[n].before,'');break
  case 'edit':edit(n);break
  case 'reject':edit(n,true);break
  case 'preview':preview();break
  case 'stash':if(persist())toast('已暂存，重新打开本页可继续核对。');break
  case 'next':dialog.close();goNext();break
  case 'commit':{
   const next=commit(s.book,s.draft)
   s.book=next;s.page=2;s.draft=null;s.incoming=null;s.chatName='';s.taskName='完整任务表 · 第 '+next.batches.length+' 批'
   undo=[];dialog.close();save(true);break
  }
  case 'result':s.page=2;error='';save(true);break
  case 'retrySave':save(true);if(storageWarn)toast('仍无法保存，请先下载完整任务表。');break
  case 'continue':
   if(s.incoming&&!splitBatch(s.book,s.incoming).fresh.length){
    s.incoming=null;s.chatName=''
    if(s.importProblem?.id==='chat')delete s.importProblem
   }
   s.page=0;s.tab=s.incoming?'chats':'tasks';error='';save(true);break
  case 'export':
   if(param==='json')download(param,JSON.stringify(s.book,null,2),'完整任务表')
   if(param==='csv')download(param,csv(s.book.tasks),'任务简表')
   if(param==='md')download(param,report(s.book),'变更说明')
   break
  case 'report':modal('变更详情',`<pre>${h(report(s.book))}</pre>`,button('export:md','下载变更说明','Download'),true);break
  case 'history':{
   const b=s.book.batches[n]
   modal('处理记录',`<h3>${h(b.name)}</h3><p>${h(b.meta.model)} · ${h(b.meta.version)} · ${h(b.meta.ms)} ms</p>
   <details><summary>模型原始输出</summary><pre>${h(b.meta.raw)}</pre></details>
   ${b.messages.map(m=>citation(m)).join('')}`,button('report','变更详情','History'),true);break
  }
 }
}
document.addEventListener('click',e=>{
 const el=e.target.closest('[data-act]')
 if(!el||el.disabled)return
 try{act(...el.dataset.act.split(':'))}catch(e){toast(e.message)}
})
document.addEventListener('change',e=>{
 const el=e.target
 if(el.type==='file'){files(el.id==='taskFile'?'task':'chat',el.files[0]);el.value=''}
 if(el.dataset.issue!==undefined){
  if(changedElsewhere()){el.checked=!el.checked;return}
  const id=s.book.open[Number(el.dataset.issue)].id
  s.draft.resolved=s.draft.resolved.filter(k=>k!==id)
  if(el.checked)s.draft.resolved.push(id)
  const scroll=dialog.querySelector('.body')?.scrollTop||0
  save();if(dialog.open){preview();dialog.querySelector('.body').scrollTop=scroll}
 }
})
document.addEventListener('dragover',e=>{e.preventDefault();if(!busy())e.target.closest('.zone')?.classList.add('drag')})
document.addEventListener('dragleave',e=>{const z=e.target.closest('.zone');if(z&&!z.contains(e.relatedTarget))z.classList.remove('drag')})
document.addEventListener('drop',e=>{
 e.preventDefault();const zone=e.target.closest('.zone')
 zone?.classList.remove('drag')
 if(zone&&!dialog.open){
   if(e.dataTransfer.files.length!==1)return toast('每个区域请放入一份文件。')
   files(zone.dataset.kind,e.dataTransfer.files[0])
 }
})
document.addEventListener('keydown',e=>{
 if(s.page!==1||dialog.open||e.isComposing)return
 if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='z'){
  e.preventDefault();if(!undo.length)return
  if(changedElsewhere())return
  const [i,prev]=undo.pop(), c=allChanges()[i];Object.assign(c,prev)
  s.focused=String(i);s.sel=queue().findIndex(t=>t.groups.some(g=>g.changes.includes(c)));save()
  toast('已撤销上一次决定')
 }
})
dialog.addEventListener('click',e=>{if(e.target===dialog&&e.target.getBoundingClientRect().left>e.clientX&&!dialog.querySelector('textarea'))dialog.close()})
render()
serverStatus().then(()=>{if(s.page===0&&!busy())render()})
