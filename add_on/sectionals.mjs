import '../question-text.js';
/** Drop-in sectional module. No dependencies; no original PDF embedded. */
const SUBJECTS={LR:'Logical Reasoning',QA:'Quantitative Aptitude',VA:'Verbal Ability & RC',AR:'Abstract Reasoning'};
const LEVELS=['Foundation','Exam Standard','Advanced','Challenging'];
const letters=['A','B','C','D','E'];
const node=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e};
function button(label,fn,cls=''){let b=node('button',label,cls);b.type='button';b.addEventListener('click',fn);return b}
function append(parent,...els){parent.append(...els);return parent}
function safeRead(k){try{return JSON.parse(localStorage.getItem(k))}catch{return null}}
function safeWrite(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch{}}
const fmt=s=>String(Math.floor(s/60)).padStart(2,'0')+':'+String(s%60).padStart(2,'0');
export async function loadSectionalCatalog(dataUrl=new URL('./sectional-data/',import.meta.url)){
 const base=new URL(dataUrl,location.href);const r=await fetch(new URL('manifest.json',base),{cache:'no-cache'});if(!r.ok)throw Error('Could not load sectional manifest');return r.json();
}
export async function loadSectional(id,dataUrl=new URL('./sectional-data/',import.meta.url)){
 if(!/^(lr|qa|va|ar)-\d{2}$/.test(id))throw Error('Invalid sectional ID');
 const r=await fetch(new URL(id+'.json',new URL(dataUrl,location.href)),{cache:'no-cache'});if(!r.ok)throw Error('Could not load sectional test');
 const data=await r.json();data.questions.forEach(examText.prepare);return data;
}
export async function mountSectionals(root,{dataUrl=new URL('./sectional-data/',import.meta.url),onComplete=null}={}){
 // Retire the old drop-in records only after their backups are written.
 try {
   for(const name of Object.keys(localStorage).filter(k=>/^cet-sectionals-v[12]:/.test(k))){
     const backup='before-revision-3:'+name;
     if(localStorage.getItem(backup)===null) localStorage.setItem(backup,localStorage.getItem(name));
     if(localStorage.getItem(backup)===localStorage.getItem(name)) localStorage.removeItem(name);
   }
 } catch { /* A full store leaves old records intact and isolated from v3. */ }
 if(typeof root==='string')root=document.querySelector(root);if(!root)throw Error('Missing sectional mount element');
 const base=new URL(dataUrl,location.href);root.classList.add('cet-sec');
 if(!document.querySelector('link[data-cet-sectionals]')){let l=document.createElement('link');l.rel='stylesheet';l.href=new URL('./sectionals.css',import.meta.url);l.dataset.cetSectionals='1';document.head.append(l)}
 let catalog,subject='LR',level='Foundation',test,state,clock,clockLabel,disposed=false;
 let mode=safeRead('cet-sectional-interface')==='modern'?'modern':'classic';
 const setMode=next=>{mode=next;safeWrite('cet-sectional-interface',mode)};
 const modeSwitch=refresh=>{const wrap=node('div',undefined,'sec-mode');wrap.setAttribute('role','group');wrap.setAttribute('aria-label','Test interface');for(const m of ['classic','modern']){const b=button(m==='classic'?'Classic':'Modern',()=>{setMode(m);refresh()},mode===m?'active':'');b.setAttribute('aria-pressed',String(mode===m));wrap.append(b)}return wrap};
 const key=()=> 'cet-sectionals-v3:'+test.meta.id;
 const save=()=>safeWrite(key(),state);
 const remain=()=>Math.max(0,Math.ceil((state.deadline-Date.now())/1000));
 const clear=()=>{clearInterval(clock);root.classList.remove('sec-in-exam','sec-classic','sec-modern');root.replaceChildren()};
 const full=()=>{if(!document.fullscreenElement&&root.requestFullscreen)root.requestFullscreen().catch(()=>{})};
 const exitFull=()=>{if(document.fullscreenElement===root)document.exitFullscreen().catch(()=>{})};
 const figure=(src,alt)=>{const i=node('img');i.className='sec-fig';i.src=new URL(src,base);i.alt=alt;return i};
 function rich(tag,text,cls){const el=node(tag,undefined,cls);el.innerHTML=examText.html(text);return el}
 function hasSharedContext(q){return Boolean(q.contextText?.trim()||q.tables?.length)}
 function contextContent(q,parent){
   if(q.contextText?.trim()){
     const body=node('div',undefined,'sec-reading-text');
     for(const para of q.contextText.trim().split(/\n\s*\n/))body.append(rich('p',para,'sec-reading-paragraph'));
     parent.append(body);
   }
   for(const table of q.tables||[]){
     const wrap=node('div',undefined,'sec-tablewrap'),t=node('table'),thead=node('thead'),tr=node('tr');
     for(const h of table.headers)tr.append(node('th',String(h)));
     thead.append(tr);t.append(thead);
     const tb=node('tbody');for(const row of table.rows){const rr=node('tr');for(const cell of row)rr.append(node('td',String(cell)));tb.append(rr)}
     t.append(tb);wrap.append(t);parent.append(wrap);
   }
 }
 function stemContent(q,parent){
   parent.append(rich('div',q.prompt,'sec-prompt'));
   for(const f of q.figures||[])parent.append(figure(f,'Question figure'));
 }
 function questionContent(q,parent){
   if(hasSharedContext(q)){const shared=node('div',undefined,'sec-context');contextContent(q,shared);parent.append(shared)}
   stemContent(q,parent);
 }
 function catalogView(){
   clear();exitFull();
   const h=node('header',undefined,'sec-catalog-head');append(h,node('h1','Sectional practice'),node('p',catalog.totalQuestions+' source-based questions · Four difficulty levels'));root.append(h);root.append(modeSwitch(catalogView));
   const tabs=node('div',undefined,'sec-tabs');for(const [k,v] of Object.entries(SUBJECTS))tabs.append(button(v,()=>{subject=k;catalogView()},subject===k?'active':''));root.append(tabs);
   const levels=node('div',undefined,'sec-tabs');for(const l of LEVELS)levels.append(button(l,()=>{level=l;catalogView()},level===l?'active':''));root.append(levels);
   const grid=node('div',undefined,'sec-cards');
   for(const m of catalog.tests.filter(x=>x.subject===subject&&x.level===level)){
     const card=node('article',undefined,'sec-card'),hist=safeRead('cet-sectionals-v3:'+m.id);
     append(card,node('h2',m.level+' '+m.levelIndex),node('p',m.questionCount+' questions · '+m.minutes+' minutes'),node('p',hist?.finished?'Completed · '+hist.score+'/'+m.questionCount:hist?'Attempt in progress':m.complete?'Ready to start':'Shortened source-verified test','sec-muted'));
     if(!m.complete)card.append(node('p','Source shortage: '+(m.targetQuestions-m.questionCount)+' questions. No filler inserted.','sec-warn'));
     const b=button(hist?.finished?'View analysis':hist?'Resume test':'Instructions',async()=>{b.disabled=true;try{test=await loadSectional(m.id,base);state=safeRead(key());if(state?.finished)results();else instructions()}catch(e){alert(e.message);b.disabled=false}},'primary');card.append(b);grid.append(card)
   }root.append(grid);
 }
 function instructions(){
   clear();const m=test.meta;const card=node('section',undefined,'sec-instructions');
   append(card,node('h1',SUBJECTS[m.subject]+' — '+m.level+' '+m.levelIndex),node('p',m.questionCount+' questions • '+m.minutes+' minutes • +1 correct, 0 incorrect/unanswered'),modeSwitch(instructions));
   const ul=node('ul');for(const x of ['You may navigate freely within the section.','Save & next records your selected option. Mark for review keeps your response.','Your timer continues if you leave fullscreen or close the page.','The test submits automatically when time expires.','Answers and source explanations are shown only after submission.'])ul.append(node('li',x));card.append(ul);
   const label=node('label',undefined,'sec-consent'),check=node('input');check.type='checkbox';append(label,check,node('span','I have read and understood the instructions.'));card.append(label);
   const go=button(state?'Resume in fullscreen':'Start in fullscreen',()=>{if(!state){state={deadline:Date.now()+m.minutes*60000,answers:{},visited:{},marked:{},index:0,times:{},entered:Date.now()};save()}else state.entered=Date.now();full();exam()},'primary');
   go.disabled=true;check.addEventListener('change',()=>go.disabled=!check.checked);append(card,go,button('Back to sectionals',catalogView));root.append(card)
 }
 function recordTime(){if(!state||state.finished)return;const k=test.questions[state.index]?.id;if(k&&state.entered)state.times[k]=(state.times[k]||0)+Math.max(0,Math.round((Date.now()-state.entered)/1000));state.entered=Date.now()}
 function move(i){recordTime();state.index=Math.min(Math.max(0,i),test.questions.length-1);save();exam()}
 function finish(auto=false){if(state.finished)return;if(!auto&&!confirm('Submit this section? You will not be able to change your answers.'))return;recordTime();state.finished=true;state.score=test.questions.filter(q=>state.answers[q.id]===q.answer).length;state.finishedAt=Date.now();save();results();if(onComplete)onComplete(report())}
 function exam(){
   // Keep the passage scroll position when navigating within the same set.
   const previous=root.querySelector('.sec-reading-scroll');
   const previousGroup=previous?.dataset.group, previousScroll=previous?.scrollTop||0;
   clear();if(disposed)return;if(remain()===0){finish(true);return}
   const q=test.questions[state.index];if(!q){finish(true);return}
   state.visited[q.id]=true;save();root.classList.add('sec-in-exam','sec-'+mode);

   const head=node('header',undefined,'sec-exam-head');
   const identity=node('div',undefined,'sec-exam-identity');
   append(identity,node('strong','MBA CET · '+test.meta.id.toUpperCase()),node('small',SUBJECTS[test.meta.subject]+' · '+test.meta.level));
   const timer=node('div',undefined,'sec-timer-wrap');append(timer,node('small','Time remaining'),clockLabel=node('strong',fmt(remain()),'sec-clock'));
   append(head,identity,timer,modeSwitch(exam),button('Instructions',()=>alert('Select one option. Use Save & next to advance or mark a question for review. All selected answers count toward your score, including those marked for review. The timer continues until submission.')),button('Fullscreen',full),button('Save & exit',()=>{recordTime();save();catalogView()}));
   root.append(head);

   const bar=node('div',undefined,'sec-section-bar'),subjectLabel=node('strong',SUBJECTS[test.meta.subject]);append(bar,subjectLabel,node('span','+'+1+' correct / 0 incorrect','sec-muted'));
   root.append(bar);

   const split=hasSharedContext(q);
   const layout=node('div',undefined,'sec-exam-layout'+(split?' has-context':''));
   const work=node('div',undefined,'sec-exam-work'+(split?' has-context':''));
   if(split){
     const reading=node('section',undefined,'sec-reading-pane');
     reading.setAttribute('aria-label','Shared passage or information');
     const positions=q.group?test.questions.map((x,i)=>x.group===q.group?i+1:null).filter(x=>x!==null):[];
     const label=(q.s==='VA'&&q.topic==='RC'?'Reading passage':'Shared information')+(positions.length>1?' · Questions '+positions[0]+'–'+positions.at(-1):'');
     reading.append(node('h3',label,'sec-panel-heading'));
     const scroll=node('div',undefined,'sec-reading-scroll');scroll.dataset.group=q.group||q.id;
     contextContent(q,scroll);reading.append(scroll);work.append(reading);
     if(previousGroup===scroll.dataset.group)requestAnimationFrame(()=>{scroll.scrollTop=previousScroll});
   }
   const main=node('main',undefined,'sec-question');
   const qhead=node('div',undefined,'sec-question-head');append(qhead,node('h2','Question '+(state.index+1)+' of '+test.questions.length),node('span',q.topic+' · 1 mark','sec-muted'));main.append(qhead);
   const qbody=node('div',undefined,'sec-question-scroll');stemContent(q,qbody);
   const opts=node('div',undefined,'sec-options');
   for(const k of q.options){
     const label=node('label',undefined,'sec-option'),radio=node('input');radio.type='radio';radio.name='cet-sec-answer';radio.value=k;radio.checked=state.answers[q.id]===k;
     radio.addEventListener('change',()=>{state.answers[q.id]=k;save();renderPalette()});
     append(label,radio,node('b',k+'.'),rich('span',q.choiceTexts[k]));
     if(q.choiceFigures?.[k])label.append(figure(q.choiceFigures[k],'Option '+k));
     opts.append(label)
   }
   qbody.append(opts);main.append(qbody);work.append(main);layout.append(work);

   const side=node('aside',undefined,'sec-side'),legend=node('div',undefined,'sec-status-legend'),palette=node('div',undefined,'sec-palette'),count=node('p',undefined,'sec-answered-count');
   const states=[['answered','Answered'],['visited','Not answered'],['unvisited','Not visited'],['marked','Marked for review'],['answered-marked','Answered & marked']];
   append(side,node('h3','Question palette','sec-panel-heading'),legend,node('h4','Choose a question','sec-palette-title'),palette,count);
   function status(x){return state.marked[x.id]?(state.answers[x.id]?'answered-marked':'marked'):state.answers[x.id]?'answered':state.visited[x.id]?'visited':'unvisited'}
   function renderPalette(){
     palette.replaceChildren();legend.replaceChildren();
     const counts=Object.fromEntries(states.map(([k])=>[k,0]));test.questions.forEach(x=>counts[status(x)]++);
     for(const [k,v] of states){const entry=node('div',undefined,'sec-status-item');append(entry,node('span',String(counts[k]),'sec-status-chip '+k),node('span',v));legend.append(entry)}
     count.textContent=Object.keys(state.answers).length+' / '+test.questions.length+' answered';
     test.questions.forEach((x,i)=>{const b=button(String(i+1),()=>move(i),status(x)+(i===state.index?' current':''));b.setAttribute('aria-label','Question '+(i+1)+': '+states.find(([k])=>k===status(x))[1]);if(i===state.index)b.setAttribute('aria-current','step');palette.append(b)});
   }
   renderPalette();layout.append(side);root.append(layout);

   const footer=node('footer',undefined,'sec-exam-footer'),actions=node('div',undefined,'sec-actions');
   const prev=button('Previous',()=>move(state.index-1));prev.disabled=state.index===0;
   const mark=button(state.marked[q.id]?'Unmark & next':'Mark for review & next',()=>{state.marked[q.id]=!state.marked[q.id];move(state.index+1)});
   const clearResponse=button('Clear response',()=>{delete state.answers[q.id];save();exam()});
   const next=button(state.index===test.questions.length-1?'Save response':'Save & next',()=>move(state.index+1),'primary');
   append(actions,prev,mark,clearResponse,next);
   const submitArea=node('div',undefined,'sec-submit-area');submitArea.append(button('Submit test',()=>finish(),'primary'));
   append(footer,actions,submitArea);root.append(footer);
   clock=setInterval(()=>{if(remain()===0)finish(true);else clockLabel.textContent=fmt(remain())},250)
 }
 function report(){const byTopic={};let attempted=0,correct=0;for(const q of test.questions){const x=byTopic[q.topic]??={total:0,attempted:0,correct:0,seconds:0};x.total++;x.seconds+=state.times[q.id]||0;if(state.answers[q.id]){attempted++;x.attempted++}if(state.answers[q.id]===q.answer){correct++;x.correct++}}return {testId:test.meta.id,score:correct,total:test.questions.length,attempted,accuracy:attempted?correct/attempted:0,byTopic}}
 function results(){
   clear();exitFull();const r=report();const head=node('header',undefined,'sec-catalog-head');append(head,node('h1','Sectional analysis'),node('p',SUBJECTS[test.meta.subject]+' · '+test.meta.level+' '+test.meta.levelIndex),button('Back to sectionals',catalogView));root.append(head);
   const metrics=node('div',undefined,'sec-cards');for(const [title,value] of [['Score',r.score+'/'+r.total],['Attempted',r.attempted+'/'+r.total],['Accuracy',Math.round(r.accuracy*100)+'%']]){let c=node('article',undefined,'sec-card');append(c,node('p',title),node('h2',value));metrics.append(c)}root.append(metrics);
   const t=node('table'),tr=node('tr');for(const h of ['Topic','Correct','Attempted','Total','Time'])tr.append(node('th',h));t.append(tr);for(const [k,v] of Object.entries(r.byTopic)){const row=node('tr');for(const c of [k,v.correct,v.attempted,v.total,fmt(v.seconds)])row.append(node('td',String(c)));t.append(row)}root.append(t);
   const heading=node('h2','Answer review');root.append(heading);
   for(const [i,q] of test.questions.entries()){const d=node('details',undefined,'sec-review');const yes=state.answers[q.id]===q.answer;d.append(node('summary','Q'+(i+1)+' · '+(yes?'Correct':state.answers[q.id]?'Incorrect':'Unanswered')+' · '+q.topic));questionContent(q,d);for(const k of q.options){let o=rich('div',k+'. '+q.choiceTexts[k]+' '+(k===q.answer?'✓ Correct answer':'') +(k===state.answers[q.id]?' · Your answer':''));if(q.choiceFigures?.[k])o.append(figure(q.choiceFigures[k],'Option '+k));d.append(o)}d.append(rich('p',q.explanation||'The uploaded answer key contains the answer only; no explanation was recovered.'));d.append(node('p',q.verification,'sec-muted'));root.append(d)}
 }
 root.replaceChildren(node('p','Loading sectional question bank…'));
 try{catalog=await loadSectionalCatalog(base);catalogView()}catch(e){root.replaceChildren(node('p',e.message));throw e}
 return {destroy(){disposed=true;clear();exitFull()},getCatalog(){return catalog},getReport(){return test&&state?.finished?report():null}};
}
