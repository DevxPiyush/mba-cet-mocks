import {readFileSync,existsSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'

const root='add_on/sectional-data/'
const read=file=>JSON.parse(readFileSync(root+file,'utf8'))
const manifest=read('manifest.json')
assert.equal(manifest.version,3)
const tests={}
const ids=new Set(), fingerprints=new Set()
const totals={LR:0,QA:0,VA:0,AR:0}
for(const entry of manifest.tests){
  const {id}=entry
  assert.match(id,/^(lr|va|ar|qa)-(0[1-9]|1\d|20)$/)
  const {meta,questions}=read(id+'.json')
  assert.equal(meta.id,id)
  assert.equal(meta.subject,id.slice(0,2).toUpperCase())
  assert.equal(questions.length,meta.questionCount,id)
  assert.equal(questions.length,meta.targetQuestions,id)
  totals[meta.subject]+=questions.length
  for(const q of questions){
    assert.ok(q.id && !ids.has(q.id),id+' duplicate '+q.id)
    ids.add(q.id)
    assert.ok(q.fingerprint && !fingerprints.has(q.fingerprint),q.id)
    fingerprints.add(q.fingerprint)
    assert.ok(q.prompt?.trim() && q.answer && q.options.includes(q.answer),q.id)
    for(const c of q.options) assert.ok(q.choiceTexts?.[c] || q.choiceFigures?.[c],q.id)
    for(const table of q.tables || []) {
      assert.ok(table.headers.length && table.rows.length,q.id)
      assert.ok(table.rows.every(row=>row.length===table.headers.length),q.id)
    }
    assert.ok(!q.contextText || q.contextText.trim()!==q.prompt.trim(),q.id)
    for(const f of [...(q.figures||[]),...Object.values(q.choiceFigures||{})]){
      assert.match(f,/^figures\/[a-f0-9]+\.svg$/)
      assert.ok(existsSync(root+f),f)
    }
  }
  tests[id]={...meta,keyed:questions.length,questions}
}
assert.equal(Object.keys(tests).length,80)
assert.deepEqual(totals,{LR:1200,QA:800,VA:800,AR:200})
const rc=tests['va-01'].questions.slice(0,8)
assert.equal(new Set(rc.map(q=>q.prompt)).size,8)
assert.ok(rc.every(q=>q.contextText===rc[0].contextText && q.contextText.endsWith('real solutions.')))
writeFileSync('sectionals.js','const sectionalTests='+JSON.stringify(tests)+';\n')
console.log('Validated revision 3: 80 sectionals, 3,000 unique IDs and fingerprints, answer labels and figure paths')
