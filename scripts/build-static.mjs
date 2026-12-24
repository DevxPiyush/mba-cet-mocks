import "./bundle.cjs"
import "./sectionals.mjs"
import "./test-formatting.mjs"
import './audit-answers.mjs'
import {mkdirSync,copyFileSync,cpSync} from 'node:fs'
mkdirSync('public/dist',{recursive:true})
for (const file of ['index.html','style.css','study.svg','app.js','question-text.js','papers.js','sectionals.js']) copyFileSync(file,'public/'+file)
cpSync('dist/figures','public/dist/figures',{recursive:true})
cpSync('add_on/sectional-data/figures','public/add_on/sectional-data/figures',{recursive:true})
