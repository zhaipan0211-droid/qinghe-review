import test from 'node:test'
import assert from 'node:assert/strict'
import {start,readCSV,restore,propose,commit,splitBatch,csv,context,TASK,CHAT,report} from '../public/core.mjs'
import {requestFor,parseAnswer,analyze} from '../model.mjs'
const original=readCSV('编号,工作项,责任人,当前安排,截止日,验收条件\r\nT,订阅,元,开发中,未定,回执\r\nK,支付,桑,未排期,未定,未定',TASK)
const messages=readCSV('编号,时间,来源,内容\nM1,9月8日,项目经理,改由明负责\nM2,9月8日,开发,正在自测',CHAT)
const model={items:[{task:'T',summary:'交接',refs:['M1','M2'],questions:['自测何时结束？'],changes:[
 {field:'责任人',why:'明确改派',value:'明',refs:['M1']},{field:'当前安排',why:'自测',value:'自测中',refs:['M2']}]}]}
const book=start(original)
const draft=()=>({name:'测试',messages,review:propose(book,messages,model)})
function decided(){
 const d=draft()
 Object.assign(d.review[0].changes[0],{action:'否决',reason:'独立测试',final:'元'})
 Object.assign(d.review[0].changes[1],{action:'修改',reason:'保留开发状态',final:'开发自测中'})
 return d
}
test('UTF-8 BOM、逗号、嵌入双引号和换行',()=>{
 const rows=[{...original[0],工作项:'"a",b\n新行'}]
 assert.deepEqual(readCSV(csv(rows),TASK),rows)
})
test('任意列序与空行',()=>assert.equal(readCSV('时间,来源,内容,编号\n\n9时,甲,核查,R',CHAT)[0].编号,'R'))
test('安全导出公式形前缀',()=>assert.match(csv([{...original[0],工作项:'=1+1'}]),/"'=1\+1"/))
test('不完整和重复输入拒收',()=>{
 for(const bad of ['编号,内容\nx,1','编号,时间,来源,内容\nA,B,C,"D','编号,时间,来源,内容\nA,B,C,D\nA,B,C,D','编号,时间,来源,内容\n,时间,甲,内容'])assert.throws(()=>readCSV(bad,CHAT))
})
test('漏掉的消息留在未关联队列',()=>assert.equal(propose(book,messages,{items:[]}).length,2))
test('未知任务、越界字段和虚假证据均禁止写入',()=>{
 for(const edit of [i=>i.task='X',i=>i.refs=[],i=>i.changes[0].refs=[],i=>i.changes[0].refs=['错'],i=>i.changes[0].field='编号',i=>i.changes.push(i.changes[0]),i=>i.changes[1].value=' ']){
  const m=structuredClone(model);edit(m.items[0]);assert.throws(()=>propose(book,messages,m))
 }
})
test('未决定不写入，当前值改变不写入',()=>{
 assert.throws(()=>commit(book,draft()))
 const d=decided();d.review[0].changes[0].before='不匹配';assert.throws(()=>commit(book,d))
 assert.deepEqual(book.tasks,original)
})
test('保留否决、保存修改、原表与未提及任务不变',()=>{
 const next=commit(book,decided())
 assert.equal(next.tasks[0].责任人,'元');assert.equal(next.tasks[0].当前安排,'开发自测中')
 assert.deepEqual(next.tasks[1],book.tasks[1]);assert.equal(book.tasks[0].当前安排,'开发中')
 assert.deepEqual(restore(JSON.stringify(next)),next);assert.match(report(next),/否决/)
})
test('混合批次只分析新增，同号改正文报错',()=>{
 const next=commit(book,decided()),newMsg={...messages[0],编号:'Z'}
 assert.deepEqual(splitBatch(next,[...messages,newMsg]).fresh,[newMsg])
 assert.throws(()=>splitBatch(next,[{...messages[0],内容:'更改'}]))
 assert.throws(()=>commit(next,decided()))
})
test('损坏的历史不能覆盖当前结果',()=>{
 const next=commit(book,decided());next.tasks[0].当前安排='已发布';assert.throws(()=>restore(JSON.stringify(next)))
})
test('旧问题可关闭，不重复生成',()=>{
 const next=commit(book,decided()), d={messages:[{...messages[0],编号:'ZZ'}],name:'后续',review:[{summary:'无变更',task:'T',refs:['ZZ'],questions:['自测何时结束？'],changes:[]}],resolved:[next.open[0].id]}
 assert.deepEqual(restore(JSON.stringify(commit(next,d))).open,[])
})
test('提示词可切换，密钥不进入消息',()=>{
 const a=requestFor(context(book,messages),{version:'v1',model:'test',key:'never-in-content'})
 const b=requestFor(context(book,messages),{version:'v2',model:'test'})
 assert.notEqual(a.messages[0].content,b.messages[0].content)
 assert.deepEqual(a.messages[1],b.messages[1]);assert(!JSON.stringify(a).includes('never-in-content'))
})
test('拒绝非 JSON、全空白与缺密钥',async()=>{
 for (const raw of ['  ','{','解释'])assert.throws(()=>parseAnswer(raw))
 await assert.rejects(analyze({},{}))
})
test('调用失败不会改动已确认状态',async()=>{
 const before=commit(book,decided()),copy=structuredClone(before)
 await assert.rejects(analyze(context(before,messages),{key:'test-only',base:'http://127.0.0.1:1',version:'v2',model:'test'}))
 assert.deepEqual(before,copy)
})

test('上批交接备注随历史摘要传递，不混入新消息的证据',()=>{
 const d=decided()
 d.review[0].note='请按最新决定核对交接。'
 const prior=restore(JSON.stringify(commit(book,d)))
 const incoming=[{...messages[0],编号:'N'}]
 const req=context(prior,incoming)
 assert.equal(req.previous[0].note,d.review[0].note)
 assert.deepEqual(req.messages,incoming)
 assert.throws(()=>propose(prior,incoming,model))
})
test('破损批次信息与错误的备注类型在导入时拦截',()=>{
 for(const change of [b=>b.meta=null,b=>b.meta={model:[]},b=>b.review=null,b=>b.review[0].note=42,b=>b.resolved={},b=>b.timestamp=null]){
  const saved=commit(book,decided())
  change(saved.batches[0])
  assert.throws(()=>restore(JSON.stringify(saved)),/批次信息|核对记录/)
 }
})
