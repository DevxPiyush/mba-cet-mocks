import {readFileSync,readdirSync,writeFileSync} from 'node:fs'
const root='add_on/sectional-data/'
const tests={}
for(const file of readdirSync(root).sort()){
  if(!/^[a-z]{2}-\d\d\.json$/.test(file)) continue
  const {meta,questions}=JSON.parse(readFileSync(root+file))
  if(questions.length!==meta.questionCount) throw Error(file)
  tests[meta.id]={...meta,keyed:questions.filter(q=>q.answer).length,questions}
}
if(Object.keys(tests).length!==80) throw Error('Incomplete sectionals')
writeFileSync('sectionals.js','const sectionalTests='+JSON.stringify(tests)+';\n')
