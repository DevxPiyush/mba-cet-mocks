import {readFileSync} from 'node:fs'
const read = path => JSON.parse(readFileSync(new URL(path,import.meta.url),'utf8'))
const cache = new Map()
export function bank(group,premium) {
  const key = group+':'+premium
  if (cache.has(key)) return cache.get(key)
  const result = {}
  if (group === 'full') {
    result.manifest=read('./dist/data/manifest.json')
    for(const mock of result.manifest.mocks) {
      const id='mock-'+String(mock.id).padStart(2,'0')
      if(premium || id==='mock-01') result[id]=read('./dist/data/'+id+'.json')
    }
    result.practice=premium?read('./dist/data/practice.json'):{questions:[]}
  } else if (['lr','qa','ar','va'].includes(group)) {
    for(let i=1;i<=20;i++) {
      const id=group+'-'+String(i).padStart(2,'0')
      const {meta,questions}=read('./add_on/sectional-data/'+id+'.json')
      result[id]={...meta,keyed:questions.length,questions:premium||i===1?questions:[]}
    }
  } else return null
  cache.set(key,result)
  return result
}
