// Keep a content-bound record of solved questions. A change to a verified
// prompt, diagram, answer or explanation invalidates its previous review.
import {readFileSync,writeFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {runInNewContext} from 'node:vm'
import '../question-text.js'

const read = name => readFileSync(name,'utf8')
const file = 'ANSWER_REVIEW.json'
const bank = runInNewContext(read('papers.js')+'\n'+read('sectionals.js')+'\n;({...papers,...sectionalTests})')
const reviewed = {}, counts = {}, pending = {}
const digest = data => createHash('sha256').update(data).digest('hex')
for (const [test,paper] of Object.entries(bank)) {
  if (!paper.questions) continue
  pending[test]=[]
  for (const [index,q] of paper.questions.entries()) {
    examText.prepare(q)
    const subject = counts[q.s] ??= {total:0,solved:0}
    subject.total++
    if (q.verification !== 'Independently solved') {
      pending[test].push(index+1)
      continue
    }
    if (!q.explanation || !q.options.includes(q.answer)) throw Error(q.id)
    subject.solved++
    const assets = [...q.figures||[], ...Object.values(q.choiceFigures||{})].map(path =>
      digest(readFileSync((test.startsWith('mock-') || test==='practice'?'dist/':'add_on/sectional-data/')+path)))
    reviewed[test+'#'+(index+1)] = {answer:q.answer,hash:digest(JSON.stringify([q,assets]))}
  }
}
const report = JSON.stringify({counts,reviewed,pending},null,2)+'\n'
if (process.argv.includes('--record')) writeFileSync(file,report)
else if (read(file)!==report) throw Error('Answer review changed. Inspect the affected questions before recording the new review.')
console.log(counts)
