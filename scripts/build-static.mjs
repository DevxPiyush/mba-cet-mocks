import "./bundle.cjs"
import "./sectionals.mjs"
import "./test-formatting.mjs"
import './audit-answers.mjs'
import {buildSync} from 'esbuild'
import {mkdirSync,copyFileSync,cpSync,rmSync} from 'node:fs'
mkdirSync('public/dist',{recursive:true})
for (const file of ['index.html','style.css','study.svg','question-text.js','abstract-explanations.json','topic-map.json']) copyFileSync(file,'public/'+file)
copyFileSync('src/app.js','public/app.js')
cpSync('dist/figures','public/dist/figures',{recursive:true})
cpSync('add_on/sectional-data/figures','public/add_on/sectional-data/figures',{recursive:true})

for (const file of ['papers.js','sectionals.js']) rmSync('public/'+file,{force:true})
buildSync({entryPoints:['auth.mjs'],outfile:'public/auth.js',bundle:true,minify:true,platform:'browser'})
copyFileSync('public/auth.js','auth.js')
