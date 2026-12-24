import assert from 'node:assert/strict'
import {readFileSync, statSync} from 'node:fs'

const root = new URL('./sectional-data/', import.meta.url)
const read = file => JSON.parse(readFileSync(new URL(file, root), 'utf8'))
const manifest = read('manifest.json')
const levels = ['Foundation', 'Exam Standard', 'Advanced', 'Challenging']
const ids = new Set()
const fingerprints = new Set()
const groups = new Map()
const counts = {}
const topics = {}
const difficulties = {}

function increment(counter, key) {
  counter[key] = (counter[key] ?? 0) + 1
}

assert.equal(manifest.tests.length, 80)
for (const test of manifest.tests) {
  const {meta, questions} = read(test.id + '.json')
  assert.deepEqual(meta, test)
  assert.equal(questions.length, test.questionCount, test.id)
  const actual = {}
  for (const q of questions) {
    assert.equal(q.s, test.subject, q.id)
    assert(q.id && !ids.has(q.id), q.id)
    assert(q.fingerprint && !fingerprints.has(q.fingerprint), q.id)
    ids.add(q.id)
    fingerprints.add(q.fingerprint)
    assert(Object.hasOwn(q.choiceTexts, q.answer), q.id)
    assert.deepEqual(new Set(q.options), new Set(Object.keys(q.choiceTexts)), q.id)
    assert(q.prompt.trim() && Object.values(q.choiceTexts).every(v => v.trim()), q.id)
    assert(!q.asset && !q.context, q.id)
    if (q.group) {
      if (!groups.has(q.group)) groups.set(q.group, test.id)
      assert.equal(groups.get(q.group), test.id, q.group)
    }
    for (const file of [...(q.figures ?? []), ...Object.values(q.choiceFigures ?? {})]) {
      assert(/^figures\/[a-f0-9]+\.svg$/.test(file) && statSync(new URL(file, root)).isFile(), file)
    }
    increment(counts, q.s)
    increment(actual, q.topic)
    increment(topics[q.s] ??= {}, q.topic)
    const byLevel = difficulties[q.s] ??= {}
    increment(byLevel[test.level] ??= {}, q.difficulty)
  }
  assert.deepEqual(actual, test.topicActual, test.id)
}
assert.equal(ids.size, manifest.totalQuestions)
assert.deepEqual(counts, manifest.subjects)
for (const subject of Object.keys(counts)) {
  console.log(subject, topics[subject])
  for (const level of levels) {
    const tests = manifest.tests.filter(t => t.subject === subject && t.level === level)
    assert.equal(tests.length, 5, subject + ' ' + level)
    console.log(level, difficulties[subject][level])
  }
}
console.log('PASS', ids.size, 'unique questions,', groups.size, 'intact groups', counts)
