const fs=require('node:fs')
const dir=__dirname+'/../dist/'
const papers={}
for(const file of fs.readdirSync(dir+'data')){
 if(/^(manifest|mock-\d+|practice)\.json$/.test(file))
   papers[file.slice(0,-5)]=JSON.parse(fs.readFileSync(dir+'data/'+file))
}
fs.writeFileSync(dir+'../papers.js','const papers='+JSON.stringify(papers)+';\n')
