import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import '../question-text.js'

const collections = ['papers','sectionals'].map((file,i)=>
  runInNewContext(readFileSync(file+'.js','utf8')+'\n'+(i?'sectionalTests':'papers')))
const noise = /Prep4MBA|TO BE FILLED - (?:figure|«gure)|[«¬]|\nFor question \d+|MAH CET (?:Crash course|Mocks)|given be low|\becacious\b|\bdicult\b|https?:\/\/|www\.|scroll\.in\/|video\s+solution|\bclick here\b|online courses contact|08796489499|&amp;|[\uE000-\uF8FF\uFFFD]|<\/?(?:ul|li|br)>/i
const mocks=Object.entries(collections[0]).filter(([name])=>name.startsWith('mock-'))
assert.equal(mocks.length,21)
for (const [name,test] of mocks) {
  assert.equal(test.questions.length,150,name)
  for (const [subject,size] of Object.entries({LR:60,AR:10,QA:40,VA:40}))
    assert.equal(test.questions.filter(q=>q.s===subject).length,size,name+' '+subject)
}
for (const [name,test] of Object.entries(collections[1])) {
  assert.equal(test.questions.length,test.targetQuestions,name)
  assert.ok(test.questions.every(q=>q.s===test.subject),name)
}
let count=0
const keyed = new Map()
for(const data of collections) for(const test of Object.values(data)) {
  for(const q of test.questions || []) {
    count++
    const values = () => [q.prompt,q.contextText,q.explanation,...Object.values(q.choiceTexts||{}),
      JSON.stringify([q.table,q.tables,q.extraTables])]
    const before=values()
    const options = [...q.options]
    assert.ok(options.includes(q.answer),q.id)
    for (const letter of options) {
      const value=q.choiceTexts?.[letter]
      assert.ok(q.choiceFigures?.[letter] || value?.trim(),q.id+' absent option '+letter)
      if (value) assert.doesNotMatch(value,/\n(?:[0-9.]+(?:∘|th|rd|%)|[#@%∗]{2}|[A-Z] % [A-Z]|\s*For question \d+|\s*Prep4MBA)/i,q.id)
    }
    examText.prepare(q)
    assert.ok(q.prompt?.trim() || q.figures?.length,q.id)
    const choices=options.map(letter=>q.choiceFigures?.[letter]||q.choiceTexts[letter].trim())
    assert.equal(new Set(choices).size,choices.length,q.id+' repeated option')
    const correctChoice=choices[options.indexOf(q.answer)]
    const item=JSON.stringify([q.prompt,q.contextText,q.table,q.tables,q.extraTables,q.figures,choices.sort()])
    if(keyed.has(item)) assert.equal(keyed.get(item),correctChoice,q.id+' inconsistent duplicate key')
    keyed.set(item,correctChoice)
    if(!q.contextText && !q.table && !q.figures?.length) {
      assert.doesNotMatch(q.prompt,/^(?:Where did Sarah|Who plays Volleyball|find out the correct combination|Who is in the middle|If Then find|Insert the missing number in the following question$|According to the passage, why do people in meetings)/i,q.id)
    }
    if (q.s === "QA") {
      assert.ok(q.prompt.trim(),q.id)
      assert.doesNotMatch(q.prompt,/\n[π0-9]\n[π0-9]/,q.id)
      for(const choice of Object.values(q.choiceTexts||{}))
        assert.doesNotMatch(choice,/\n(?:[0-9π]+[ %:]*){1,4}\n/,q.id)
    }
    if (q.s === "AR") assert.ok(q.figures?.length || q.table || q.tables?.length,q.id)
    values().forEach((value,i)=>{
      if(typeof value!=='string') return
      if(before[i]?.trim() && i!==1 && i!==2) assert.ok(value.trim(),q.id+' empty field '+i)
      assert.doesNotMatch(value,noise,q.id+' field '+i)
      assert.doesNotMatch(examText.html(value),/&lt;\/?(?:b|i|u)&gt;/i,q.id)
    })
  }
}
assert.equal(count,6256)
assert.equal(examText.html('<b>text</b><script>'),'<strong>text</strong>&lt;script&gt;')
console.log('PASS formatting checks for '+count+' questions')
