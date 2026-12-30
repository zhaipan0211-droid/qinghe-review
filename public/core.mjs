// 可在浏览器和 Node 中运行的纯函数。所有对清单的修改集中在 commit。
export const FIELDS = ['责任人','截止日','当前安排','验收条件','工作项']
export const TASK = ['编号','工作项','责任人','当前安排','截止日','验收条件']
export const CHAT = ['编号','时间','来源','内容']
export const FORMAT = 'qinghe/1'
export function check(ok, message) { if (!ok) throw new Error(message) }
const str = v => typeof v === 'string' && v.trim().length > 0
const list = a => Array.isArray(a)
export function validateRows(rows, cols) {
  check(list(rows) && rows.length, '没有有效数据，请检查文件是否只有表头。')
  const seen = new Set()
  for (const [i, r] of rows.entries()) {
    check(r && cols.every(k=> typeof r[k] === 'string'), `第 ${i+2} 行缺少字段。`)
    for (const k of cols===TASK ? ['编号','工作项'] : ['编号','内容']) {
      check(str(r[k]), `第 ${i+2} 行的“${k}”为空。`)
    }
    check(!seen.has(r.编号), `第 ${i+2} 行的编号 ${r.编号} 重复，请先合并或更正。`)
    seen.add(r.编号)
  }
  return rows
}

export function readCSV(text, cols) {
  text = text.replace(/^\uFEFF/, '').replace(/\r\n?/g,'\n')
  check(!text.includes('\0'), '请将 CSV 另存为 UTF-8 编码。')
  let row=[], val='', quoted=false, endQuote=false
  const rows=[]
  for(let i=0;i<=text.length;i++) {
    const c=text[i] ?? '\n'
    if(quoted) {
      if(c==='"' && text[i+1]==='"') { val+='"'; i++ }
      else if(c==='"'){ quoted=false; endQuote=true }
      else val+=c
    } else if(c===',' || c==='\n'){
      row.push(val); val=''; endQuote=false
      if(c==='\n'){ if(row.some(x=>x.trim())) rows.push(row); row=[] }
    } else if(c==='"' && !val && !endQuote) quoted=true
    else {
      check(!endQuote && c!=='"',`第 ${rows.length+1} 行的双引号格式不正确。`)
      val+=c
    }
  }
  check(!quoted,'CSV 中存在未闭合的双引号。')
  const title=(rows.shift() || []).map(x=>x.trim())
  const missing=cols.filter(k=>!title.includes(k))
  check(!missing.length, `请检查文件类型，缺少列“${missing.join('、')}”。`)
  check(title.length===cols.length,'表头含重复列或多余列，请核对模板。')
  return validateRows(rows.map((values,i)=>{
    check(values.length===title.length, `第 ${i+2} 行应有 ${title.length} 列，实际 ${values.length} 列。`)
    return Object.fromEntries(title.map((k,j)=>[k,k==='编号'?values[j].trim():values[j]]))
  }),cols)
}

export function csv(rows, cols=TASK){
  const quote=x=>'"'+String(x).replace(/^[\s]*[=+@-]/, m=>"'"+m).replaceAll('"','""')+'"'
  return '\uFEFF'+[cols,...rows.map(r=>cols.map(k=>r[k]))].map(line=>line.map(quote).join(',')).join('\r\n')
}

export function start(tasks) {
  return {format:FORMAT,tasks:validateRows(tasks,TASK),batches:[],open:[]}
}
export function splitBatch(book,incoming) {
  const known=new Map(book.batches.flatMap(b=>b.messages).map(r=>[r.编号,r]))
  const fresh=[],skipped=[]
  for (const row of validateRows(incoming,CHAT)) {
    const prev=known.get(row.编号)
    if (!prev) fresh.push(row)
    else {
      check(CHAT.every(k=>prev[k]===row[k]), `编号 ${row.编号} 与已保存记录内容不同。请更正编号或核实原文，旧数据未更改。`)
      skipped.push(row.编号)
    }
  }
  return {fresh,skipped}
}

export function context(book,messages) {
  const last=book.batches.at(-1)
  return {tasks:book.tasks,unresolved:book.open,previous:last?.review.map(g=>({
    task:g.task,summary:g.summary,...(g.note?{note:g.note}:{}),
    decisions:g.changes.map(c=>({field:c.field,action:c.action,reason:c.reason,final:c.final}))
  }))||[],messages}
}

// 引用和原值永远从输入取。拒绝未知编号、空证据、同一字段重复建议。
export function validateModel(answer,tasks,messages) {
  const allowed=new Map(tasks.map(t=>[t.编号,t])), ids=new Set(messages.map(m=>m.编号))
  const used=new Set(), covered=new Set()
  check(list(answer?.items),'模型没有返回有效的分组列表，请重试。')
  const refs=a=>{
    check(list(a)&&a.length&&a.every(r=>ids.has(r)),'模型引用了不存在的消息或没有提供证据，未生成可写入的建议。')
    a.forEach(r=>covered.add(r))
    return [...new Set(a)]
  }
  const result=answer.items.map(g=>{
    check(g && (allowed.has(g.task)||g.task===''),'模型关联了未知任务，未改动清单。')
    check(str(g.summary)&&list(g.changes)&&list(g.questions)&&g.questions.every(str),'模型缺少摘要、变更或待核实问题列表。')
    check(g.task || !g.changes.length,'未关联的信息不能修改任务。')
    const changes=[]
    const basis=new Set(refs(g.refs))
    for(const c of g.changes){
      check(c && FIELDS.includes(c.field)&&str(c.value)&&str(c.why),'模型返回的字段、候选值或依据无效。')
      const before=allowed.get(g.task)[c.field]
      const key=JSON.stringify([g.task,c.field])
      check(!used.has(key), '同一字段出现多套建议，请重新分析。'); used.add(key)
      const evidence=refs(c.refs)
      evidence.forEach(x=>basis.add(x))
      if(c.value.trim()!==before.trim()) changes.push({field:c.field,before,value:c.value.trim(),why:c.why,refs:evidence})
    }
    return {task:g.task,summary:g.summary,refs:[...basis],changes,questions:[...new Set(g.questions)]}
  })
  for (const m of messages) if(!covered.has(m.编号)) result.push({task:'',summary:'模型未提及此消息，请人工核实。',refs:[m.编号],changes:[],questions:[`${m.编号} 对应哪项任务，是否需要追踪？`]})
  return result
}

export function propose(book, messages, answer) {
  const groups=validateModel(answer, book.tasks,messages)
  return groups.map(g=>({...g,changes:g.changes.map(c=>({...c,action:'',reason:'',final:c.before}))}))
}
export function issues(book,review,resolved=[]) {
  const open=book.open.filter(q=>!resolved.includes(q.id))
  for(const g of review) for(const text of g.questions) {
    if(![...book.open,...open].some(q=>q.task===g.task&&q.text.trim()===text.trim())){
      open.push({id:JSON.stringify([book.batches.length,g.task,text]),task:g.task,text,refs:g.refs})
    }
  }
  return open
}

export function commit(book, draft) {
  const {messages,review,resolved=[],name,meta={},timestamp=new Date().toISOString()}=draft
  check(str(name)&&list(review)&&list(resolved),'核对数据不完整。')
  check(!splitBatch(book,messages).skipped.length,'这批记录已保存。')
  const tasks=structuredClone(book.tasks)
  const clean=validateModel({items:review},tasks,messages)
  check(clean.length===review.length && resolved.every(id=>book.open.some(q=>q.id===id)), '存在未核对的记录。')
  clean.forEach((g,i)=>{
    const task=tasks.find(t=>t.编号===g.task)
    const src=review[i]
    if(str(src.note))g.note=src.note.trim()
    check(g.changes.length===src.changes.length,'建议与最新任务表不一致。')
    g.changes.forEach((item,j)=>{
      const c=src.changes[j]
      check(c.before===task[c.field], '原值已变化，请重新分析。')
      check(['采纳','修改','否决'].includes(c.action)&&str(c.reason),'还有建议未决定或缺少理由。')
      const value=c.action==='否决'?c.before:c.action==='采纳'?c.value:c.final
      check(value===c.final&&(c.action==='否决'||str(value)), '决定与写入值不符。')
      task[c.field]=value
      Object.assign(item,{action:c.action,final:value,reason:c.reason})
    })
  })
  const batch={name,timestamp,messages,review:clean,resolved,meta}
  return {format:FORMAT,tasks,open:issues(book,clean,resolved),batches:[...book.batches,batch]}
}

// 从终态回溯得到初表，再按原决定重放，防止损坏的续办文件覆盖当前工作。
export function restore(text) {
  let doc
  try { doc=JSON.parse(text.replace(/^\uFEFF/,'')) } catch { throw Error('无法解析 JSON，请选择导出的完整任务表。') }
  check(doc?.format===FORMAT&&list(doc.batches)&&list(doc.open),'需要青禾导出的完整任务表 JSON。')
  const original=structuredClone(validateRows(doc.tasks,TASK))
  for(const b of [...doc.batches].reverse()) {
    check(b && str(b.name) && str(b.timestamp) && list(b.messages) && list(b.review) && list(b.resolved)
      && b.meta && typeof b.meta==='object' && !list(b.meta)
      && ['model','version','provider','raw'].every(k=>!(k in b.meta)||typeof b.meta[k]==='string'),
      '完整任务表中的批次信息不完整，请选择未修改的 JSON 导出文件。')
    for(const g of b.review) {
      check(g && list(g.changes) && (g.note===undefined||typeof g.note==='string'),'历史核对记录已损坏，请重新选择完整任务表。')
      for(const c of g.changes) {
        const t=original.find(r=>r.编号===g.task)
        check(c && t && FIELDS.includes(c.field)&&typeof c.before==='string'&&t[c.field]===c.final,'任务值和历史决定不一致。')
        t[c.field]=c.before
      }
    }
  }
  let replay=start(original)
  for(const b of doc.batches) replay=commit(replay,b)
  check(JSON.stringify(doc.open)===JSON.stringify(replay.open),'待核实记录与历史不一致。')
  return replay
}
export function report(book) {
  const lines=['# 青禾 · 任务变更说明','',`共 ${book.tasks.length} 项任务，已处理 ${book.batches.length} 批。`]
  const last=book.batches.at(-1)
  if(last){
    const fields=last.review.flatMap(g=>g.changes)
    const writes=fields.filter(c=>c.final!==c.before)
    lines.push('',`## 本批交接 · 更新 ${writes.length} 处，待核实 ${book.open.length} 项`,'')
    for(const g of last.review){
      const changes=g.changes.filter(c=>c.before!==c.final)
      const kept=g.changes.filter(c=>c.action==='否决').map(c=>c.field)
      const details=changes.map(c=>c.field+'改为「'+c.final+'」')
      if(kept.length)details.push(kept.join('、')+'建议被否决，保留原值')
      if(g.note)details.push(g.note)
      if(!details.length)details.push((g.task?'保留原表。':'待定位。')+g.summary)
      lines.push(`- **${g.task||'未关联'}**　${details.join('。')}（${g.refs.join('、')}）`)
    }
    lines.push('','以下保留各批次模型摘要、原始建议和处理理由。最终值以核对决定为准。')
  }
  for(const b of book.batches) {
    lines.push('',`## ${b.name} · ${b.messages.length} 条记录`,'',b.timestamp,`模型 ${b.meta.model||'未记录'}，提示词 ${b.meta.version||'未记录'}`)
    for(const g of b.review) {
      lines.push('',`### ${g.task||'未关联'}　${g.summary}`,'',`依据　${g.refs.join('、')}`)
      if(g.note)lines.push('','交接备注　'+g.note)
      for(const c of g.changes) lines.push('',`- ${c.field}　${c.action}（${c.refs.join('、')}）`,`  原值「${c.before}」　建议「${c.value}」　最终「${c.final}」`,`  建议依据　${c.why}`,`  处理理由　${c.reason}`)
      if(!g.changes.length) lines.push('- 保留原表')
      for(const q of g.questions) lines.push('- 当时待核实　'+q)
    }
    if(b.resolved.length) lines.push('','### 本批核实的历史问题','')
    for(const id of b.resolved) lines.push('- '+(JSON.parse(id)[1]||'未关联')+'　'+JSON.parse(id)[2])
  }
  lines.push('','## 当前待核实','',...book.open.map(q=>`- ${q.task||'未关联'}　${q.text}（${q.refs.join('、')}）`))
  if(!book.open.length)lines.push('无')
  return lines.join('\n')
}
