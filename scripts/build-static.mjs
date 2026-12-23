import {mkdirSync,copyFileSync,cpSync} from 'node:fs'
mkdirSync('public/dist',{recursive:true})
for (const file of ['index.html','style.css','app.js','papers.js']) copyFileSync(file,'public/'+file)
cpSync('dist/figures','public/dist/figures',{recursive:true})
