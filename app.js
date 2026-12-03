const $=id=>document.getElementById(id);
let subject="Physics", filesSelected=[], bank=[], testQuestions=[], current=0, answers={}, review=new Set(), timerHandle=null, secondsLeft=0, testStart=null, lastResult=null;
const STORE="jee_ai_test_v1", SETTINGS="jee_ai_settings_v1";
function loadStore(){try{return JSON.parse(localStorage.getItem(STORE))||{history:[],banks:{}}}catch{return{history:[],banks:{}}}}
function saveStore(s){localStorage.setItem(STORE,JSON.stringify(s))}
function settings(){try{const x=JSON.parse(localStorage.getItem(SETTINGS));if(!x)return{provider:"openrouter",model:"openrouter/free"};if(!x.provider)x.provider=x.key?"gemini":"openrouter";return x}catch{return{provider:"openrouter",model:"openrouter/free"}}}
function providerChanged(){const p=$("provider").value;if(p==="openrouter"){$("modelName").value="openrouter/free";$("apiKey").placeholder="Paste OpenRouter API key";$("providerHelp").textContent="OpenRouter free router selects an available free model. Free model availability, rate limits and PDF support vary."}else{$("modelName").value="gemini-3.8-flash";$("apiKey").placeholder="Paste Gemini API key";$("providerHelp").textContent="Gemini API. If a model is overloaded, retry later or switch providers."}}
function saveSettings(){const provider=$("provider").value;localStorage.setItem(SETTINGS,JSON.stringify({provider,key:$("apiKey").value.trim(),model:$("modelName").value.trim()||(provider==="openrouter"?"openrouter/free":"gemini-3.8-flash")}));$("statusPill").textContent="AI configured";alert("AI settings saved on this device.");}
function init(){let s=settings();$("provider").value=s.provider||"openrouter";$("apiKey").value=s.key||"";providerChanged();$("modelName").value=s.model||(s.provider==="gemini"?"gemini-3.8-flash":"openrouter/free");renderHome();if("serviceWorker"in navigator)navigator.serviceWorker.register("./sw.js").catch(()=>{});}
function show(id){document.querySelectorAll(".view").forEach(x=>x.classList.remove("active"));$(id).classList.add("active");if(id==="home")renderHome();}

function openSubject(s){
 subject=s;
 $("subjectTitle").textContent=s;
 filesSelected=[];
 bank=loadStore().banks[s]||[];
 $("pdfFiles").value="";
 $("fileList").innerHTML="";
 $("analysisStatus").textContent="";
 $("analysisProgress").style.width="0";
 $("prepareStatus").textContent="";
 renderBank();
 show("subject");
}
$("pdfFiles").addEventListener("change",e=>{
 filesSelected=[...e.target.files].filter(f=>f.type==="application/pdf"||f.name.toLowerCase().endsWith(".pdf"));
 $("fileList").innerHTML=filesSelected.map(f=>`<li>${esc(f.name)} (${(f.size/1048576).toFixed(1)} MB)</li>`).join("");
});
function esc(s){
 return String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
}

function getKey(){let k=settings().key;if(!k){alert("Add your AI provider API key in AI settings first.");show("settings");throw Error("Missing API key");}return k}
async function gemini(parts,instruction,json=true){
 const cfg=settings(),key=getKey(),provider=cfg.provider||"gemini",model=cfg.model||(provider==="openrouter"?"openrouter/free":"gemini-3.8-flash");
 if(provider==="openrouter"){
  const content=[];
  for(const p of parts){if(p.inline_data){const mime=p.inline_data.mime_type||"application/pdf";if(mime==="application/pdf")content.push({type:"file",file:{filename:"question-bank.pdf",file_data:`data:${mime};base64,${p.inline_data.data}`}});else content.push({type:"image_url",image_url:{url:`data:${mime};base64,${p.inline_data.data}`}})}else if(p.text)content.push({type:"text",text:p.text})}
  content.push({type:"text",text:instruction+(json?"\nReturn valid JSON only, without Markdown fences.":"")});
  const response=await fetch("https://openrouter.ai/api/v1/chat/completions",{method:"POST",headers:{"Authorization":`Bearer ${key}`,"Content-Type":"application/json","HTTP-Referer":location.href,"X-Title":"JEE AI Test"},body:JSON.stringify({model,messages:[{role:"user",content}],temperature:0.2,max_tokens:8192})});
  let data={};try{data=await response.json()}catch{}if(!response.ok){const msg=data.error?.message||`OpenRouter API error ${response.status}`;if(response.status===400||response.status===413)throw Error(msg+". This model/provider may not accept PDF files, or the PDF may be too large. Try a PDF-capable model or use Gemini for PDF extraction.");throw Error(msg)}
  let output=data.choices?.[0]?.message?.content;if(Array.isArray(output))output=output.map(x=>x.text||"").join("\n");if(typeof output!=="string"||!output.trim())throw Error("OpenRouter returned an empty response. Try another model.");if(!json)return output;try{return JSON.parse(output)}catch{const cleaned=output.replace(/^```(?:json)?/i,"").replace(/```$/i,"").trim();return JSON.parse(cleaned)}
 }
 const contents=[{role:"user",parts:[...parts,{text:instruction}]}],body={contents,generationConfig:{temperature:0.2,maxOutputTokens:8192}};if(json)body.generationConfig.responseMimeType="application/json";
 const url=`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(key)}`;const response=await fetch(url,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});let data={};try{data=await response.json()}catch{}if(!response.ok)throw Error(data.error?.message||`Gemini API error ${response.status}`);const output=(data.candidates?.[0]?.content?.parts||[]).map(p=>p.text||"").join("");if(!output)throw Error("AI returned an empty response. Try a smaller PDF or another model.");if(!json)return output;try{return JSON.parse(output)}catch{const cleaned=output.replace(/^```(?:json)?/i,"").replace(/```$/i,"").trim();return JSON.parse(cleaned)}
}
function toBase64(file){return new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(String(r.result).split(",")[1]);r.onerror=reject;r.readAsDataURL(file)})}
async function analyzePDFs(){
 if(!filesSelected.length){alert("Choose at least one PDF.");return}
 try{getKey()}catch{return}
 $("analyzeBtn").disabled=true;$("analysisStatus").textContent="Reading PDFs and asking AI to extract questions…";
 let extracted=[];
 try{
  for(let i=0;i<filesSelected.length;i++){
   const f=filesSelected[i];$("analysisStatus").textContent=`Analyzing ${i+1}/${filesSelected.length}: ${f.name}`;
   $("analysisProgress").style.width=`${Math.round(i/filesSelected.length*100)}%`;
   if(f.size>18*1024*1024)throw Error(`${f.name} is larger than 18 MB. Split it into smaller PDFs and retry.`);
   const b64=await toBase64(f);
   const prompt=`You are an expert JEE question-bank parser. Inspect this entire PDF, including scanned pages, diagrams, equations and tables. Extract as many complete standalone questions as possible. Do not invent unreadable text. Preserve mathematical notation in readable plain text/LaTex. For each question return: id (unique short id), question, options (array of 4 strings for MCQ, otherwise []), type ("mcq" or "written"), topic, difficulty ("Easy"/"Medium"/"Hard"), sourcePage (page number if identifiable), suppliedAnswer (if printed, else null), suppliedSolution (if printed, else null). Return JSON exactly as {"questions":[...]}. Include only actual questions, not worked examples unless they are explicitly exercises. If a question relies on a diagram, describe it in question text.`;
   const out=await gemini([{inline_data:{mime_type:"application/pdf",data:b64}}],prompt,true);
   if(Array.isArray(out.questions))extracted.push(...out.questions);
  }
  bank=dedupe(extracted).map((q,i)=>normalizeQ(q,i));
  const st=loadStore();st.banks[subject]=bank;saveStore(st);
  $("analysisProgress").style.width="100%";$("analysisStatus").textContent=`Extracted ${bank.length} questions. Review the bank below before preparing a test.`;renderBank();
 }catch(e){$("analysisStatus").textContent="Analysis failed: "+e.message;alert("PDF analysis failed:\n"+e.message)}
 finally{$("analyzeBtn").disabled=false}
}
function dedupe(arr){let seen=new Set();return arr.filter(q=>{let k=String(q.question||"").toLowerCase().replace(/[^a-z0-9]/g,"").slice(0,180);if(!k||seen.has(k))return false;seen.add(k);return true})}
function normalizeQ(q,i){return{id:String(q.id||`q${i+1}`),question:String(q.question||"").trim(),options:Array.isArray(q.options)?q.options.slice(0,6).map(String):[],type:q.type==="mcq"||q.options?.length?"mcq":"written",topic:String(q.topic||"General"),difficulty:String(q.difficulty||"Medium"),sourcePage:q.sourcePage??"",suppliedAnswer:q.suppliedAnswer??null,suppliedSolution:q.suppliedSolution??null,answer:null,solution:null,verified:false}}
function renderBank(){
 $("bankInfo").textContent=bank.length?`${bank.length} questions extracted for ${subject}. The app will solve and verify selected questions before enabling a test.`:"No analyzed questions yet.";
 $("prepareBtn").disabled=!bank.length;
 $("bankQuestions").innerHTML=bank.slice(0,12).map((q,i)=>`<div class="qitem"><span class="tag">${esc(q.topic)}</span><span class="tag">${esc(q.difficulty)}</span><div>${esc(q.question.slice(0,260))}${q.question.length>260?"…":""}</div></div>`).join("")+(bank.length>12?`<p class="small">Showing 12 of ${bank.length} extracted questions.</p>`:"");
}
async function prepareTest(){
 const n=clamp(+$("numQ").value,1,100),duration=clamp(+$("duration").value,1,300);
 if(bank.length<n){alert(`Only ${bank.length} questions are available. Upload more PDFs or reduce the question count.`);return}
 try{getKey()}catch{return}
 $("prepareBtn").disabled=true;$("prepareStatus").textContent="Selecting a balanced set and solving every selected question…";
 try{
  const mode=$("testMode").value, diff=$("difficulty").value, focus=$("focus").value;
  // Send extracted question text in chunks so PDFs are not repeatedly uploaded.
  const compact=bank.map((q,i)=>({index:i,question:q.question,options:q.options,type:q.type,topic:q.topic,difficulty:q.difficulty,suppliedAnswer:q.suppliedAnswer,suppliedSolution:q.suppliedSolution}));
  let solved=[];
  const batchSize=35;
  for(let start=0;start<compact.length;start+=batchSize){
   $("prepareStatus").textContent=`Solving and checking question batch ${Math.floor(start/batchSize)+1}/${Math.ceil(compact.length/batchSize)}…`;
   const chunk=compact.slice(start,start+batchSize);
   const prompt=`You are a careful JEE subject expert. For EACH input question, independently solve it and provide a reliable answer key. Preserve exact index values. Detect ambiguous/incorrect OCR or missing information; exclude such questions. Check supplied answer/solution against your own solution and trust neither blindly. For MCQs, answer must be the exact option text or option letter A/B/C/D; for written questions give concise final answer. Give a stepwise but concise solution. Return JSON {"solved":[{"index":0,"answer":"...","correctOption":0,"solution":"...","verified":true,"confidence":"high","issue":null,"type":"mcq"}]}. correctOption is zero-based for MCQ, otherwise null. verified true only if the question is clear and your result is consistent. Do not guess. Input questions:\n${JSON.stringify(chunk)}`;
   const out=await gemini([{text:prompt}],"Return only the requested JSON.",true);
   if(Array.isArray(out.solved))solved.push(...out.solved);
  }
  const byIndex=new Map(solved.map(x=>[Number(x.index),x]));
  let candidates=compact.map((q,i)=>({q,sol:byIndex.get(i)})).filter(x=>x.sol?.verified&&x.sol.confidence!=="low"&&x.q.question.length>8);
  if(candidates.length<n)throw Error(`Only ${candidates.length} questions passed answer verification, but you requested ${n}. Upload more questions or reduce the test size.`);
  // Ask AI to select diverse question indexes from verified pool.
  const selectionPrompt=`Select exactly ${n} distinct question indexes from this verified pool for a ${subject} JEE test. Difficulty preference: ${diff}. Focus: ${focus}. Requested format: ${mode}. Ensure topic diversity, avoid near duplicates, and prefer strong concept application. If mode is mcq, choose only MCQs; if written, choose written questions where possible; if mixed, use a balanced mix. Return JSON {"selected":[index,...]} using ONLY the original index numbers. Pool:\n${JSON.stringify(candidates.map(x=>({index:x.q.index,question:x.q.question,options:x.q.options,type:x.q.type,topic:x.q.topic,difficulty:x.q.difficulty})))}`;
  const selectedOut=await gemini([{text:selectionPrompt}],"Return only JSON.",true);
  let indices=Array.isArray(selectedOut.selected)?[...new Set(selectedOut.selected.map(Number))]:[];
  let chosen=indices.map(i=>candidates.find(x=>x.q.index===i)).filter(Boolean);
  if(mode==="mcq")chosen=chosen.filter(x=>x.q.options.length>=2);
  if(mode==="written")chosen=chosen.filter(x=>x.q.options.length<2);
  // If the AI returned too few, fill from the verified pool without duplicates.
  for(const x of candidates){if(chosen.length>=n)break;if(!chosen.some(y=>y.q.index===x.q.index)&&((mode!=="mcq"||x.q.options.length>=2)&&(mode!=="written"||x.q.options.length<2)))chosen.push(x)}
  if(chosen.length<n)throw Error(`Could not find ${n} verified questions matching this format. Try Mixed mode or upload more questions.`);
  testQuestions=chosen.slice(0,n).map(({q,sol})=>{let ci=Number.isInteger(sol.correctOption)?sol.correctOption:null;if(ci===null&&q.options.length){const a=String(sol.answer??"").trim();const m=a.match(/^\\s*([A-D])(?:[.)\\s]|$)/i);if(m)ci=m[1].toUpperCase().charCodeAt(0)-65;else{const found=q.options.findIndex(o=>o.trim().toLowerCase()===a.toLowerCase());if(found>=0)ci=found;}}return{...bank[q.index],answer:String(sol.answer??""),correctOption:ci,solution:String(sol.solution||""),verified:true,type:mode==="mixed"?(q.options.length>=2?"mcq":"written"):mode}});
  // Ensure selected answer keys exist before the test starts.
  if(testQuestions.some(q=>!q.answer||!q.solution))throw Error("Some selected questions did not receive a complete answer key. Please retry.");
  $("prepareStatus").innerHTML=`<span class="good">Ready: ${testQuestions.length} questions selected and answer keys prepared.</span>`;
  startTest(duration);
 }catch(e){$("prepareStatus").textContent="Preparation failed: "+e.message;alert("Could not prepare test:\n"+e.message)}
 finally{$("prepareBtn").disabled=false}
}
function clamp(n,min,max){return Math.max(min,Math.min(max,Number.isFinite(n)?n:min))}
function startTest(duration){current=0;answers={};review=new Set();secondsLeft=duration*60;testStart=Date.now();renderQuestion();show("test");if(timerHandle)clearInterval(timerHandle);timerHandle=setInterval(()=>{secondsLeft--;renderTimer();if(secondsLeft<=0){clearInterval(timerHandle);submitTest(true)}},1000);renderTimer()}
function renderTimer(){$("timer").textContent=`${String(Math.floor(secondsLeft/60)).padStart(2,"0")}:${String(secondsLeft%60).padStart(2,"0")}`}
function renderQuestion(){
 const q=testQuestions[current];if(!q)return;
 $("testProgress").textContent=`Question ${current+1} of ${testQuestions.length}`;$("testBar").style.width=`${(current+1)/testQuestions.length*100}%`;
 $("qTags").innerHTML=`<span class="tag">${esc(q.topic)}</span><span class="tag">${esc(q.difficulty)}</span><span class="tag">${q.type.toUpperCase()}</span>${review.has(current)?'<span class="tag">For review</span>':""}`;
 $("testQuestion").textContent=q.question;
 const ans=answers[current];
 $("testOptions").innerHTML=q.type==="mcq"&&q.options.length? q.options.map((o,i)=>`<label class="option ${ans?.choice===i?"selected":""}"><input type="radio" name="choice" ${ans?.choice===i?"checked":""} onchange="setChoice(${i})"><span><b>${String.fromCharCode(65+i)}.</b> ${esc(o)}</span></label>`).join(""):"";
 const written=q.type!=="mcq"||!q.options.length;
 $("writtenAnswer").classList.toggle("hidden",!written);$("writtenHint").classList.toggle("hidden",!written);$("attemptToggle").classList.toggle("hidden",!written);$("confidenceLabel").classList.toggle("hidden",!written);
 $("writtenAnswer").value=ans?.text||"";$("attempted").checked=!!ans?.attempted;
 $("writtenAnswer").oninput=e=>{answers[current]={...(answers[current]||{}),text:e.target.value,attempted:!!$("attempted").checked}};
 $("attempted").onchange=e=>{answers[current]={...(answers[current]||{}),attempted:e.target.checked,text:$("writtenAnswer").value}};
 $("questionGrid").innerHTML=testQuestions.map((_,i)=>`<button class="secondary fixed" style="padding:7px 10px;margin:3px;${i===current?"outline:2px solid var(--accent)":""}${answers[i]?"border-color:var(--green)":""}" onclick="jump(${i})">${i+1}${review.has(i)?"★":""}</button>`).join("");
}
function setChoice(i){answers[current]={...(answers[current]||{}),choice:i};renderQuestion()}
function moveQuestion(d){current=Math.max(0,Math.min(testQuestions.length-1,current+d));renderQuestion()}
function jump(i){current=i;renderQuestion()}
function markReview(){if(review.has(current))review.delete(current);else review.add(current);renderQuestion()}
function confirmExit(){if(confirm("Exit this test? Your current attempt will not be scored.")){clearInterval(timerHandle);show("subject")}}
function submitTest(auto=false){if(!auto&&!confirm("Submit your test now?"))return;clearInterval(timerHandle);const positive=+$("positive").value||4,negative=+$("negative").value||0;let correct=0,wrong=0,skipped=0,score=0,mcqTotal=0;
 const details=testQuestions.map((q,i)=>{const a=answers[i]||{};let status="unattempted",earned=0;if(q.type==="mcq"){mcqTotal++;if(Number.isInteger(a.choice)){if(a.choice===q.correctOption){status="correct";correct++;earned=positive}else{status="incorrect";wrong++;earned=-negative}}else skipped++}else{if(a.attempted||a.text?.trim()){status="attempted";}else skipped++}score+=earned;return{q,answer:a,status,earned}});
 lastResult={subject,score,correct,wrong,skipped,positive,negative,details,mode:$("testMode").value,date:new Date().toISOString(),duration:Math.round((Date.now()-testStart)/60000)};
 const st=loadStore();st.history.unshift({subject,score,correct,wrong,skipped,date:lastResult.date,mode:lastResult.mode,count:testQuestions.length});st.history=st.history.slice(0,100);saveStore(st);renderResults();show("results")}
function renderResults(){
 const r=lastResult;$("resultScore").textContent=`${r.score} marks`;$("resultSummary").textContent=`${r.subject} · ${r.details.length} questions · ${r.correct+r.wrong} MCQs evaluated automatically`;
 $("resultCorrect").textContent=r.correct;$("resultWrong").textContent=r.wrong;$("resultSkipped").textContent=r.skipped;
 $("reviewList").innerHTML=r.details.map((d,i)=>`<div class="qitem"><b>Q${i+1} · <span class="${d.status==="correct"?"good":d.status==="incorrect"?"bad":"muted"}">${d.status}</span></b><p>${esc(d.q.question)}</p><div class="small">Your answer: ${d.q.type==="mcq"?(Number.isInteger(d.answer.choice)?esc(d.q.options[d.answer.choice]):"Not answered"):esc(d.answer.text||"Not marked attempted")}</div><div class="small">Answer key: ${esc(d.q.answer)}</div><details><summary>View solution</summary><p>${esc(d.q.solution)}</p></details></div>`).join("");
 $("aiAnalysis").textContent="You can generate a topic-wise analysis of incorrect and attempted questions.";
}
async function analyzePerformance(){
 if(!lastResult)return;try{const weak=lastResult.details.filter(d=>d.status==="incorrect"||d.status==="attempted").map((d,i)=>({question:d.q.question,topic:d.q.topic,status:d.status,correctAnswer:d.q.answer,solution:d.q.solution,studentAnswer:d.q.type==="mcq"?d.q.options[d.answer.choice]||"Skipped":d.answer.text||"No written response"}));
 $("analysisBtn").disabled=true;$("aiAnalysis").textContent="Analyzing your mistakes…";
 const prompt=`Analyze this student's JEE ${lastResult.subject} test performance. MCQ score ${lastResult.score}; correct ${lastResult.correct}; wrong ${lastResult.wrong}; skipped ${lastResult.skipped}. Identify topic weaknesses, likely error patterns, and 3 practical next steps. Be encouraging and specific; do not claim to know reasoning not shown by data. Mistake data: ${JSON.stringify(weak)}. Return JSON {"summary":"...","weakTopics":["..."],"mistakePatterns":["..."],"nextSteps":["..."]}.`;
 const out=await gemini([{text:prompt}],"Return only JSON.",true);
 $("aiAnalysis").innerHTML=`<p>${esc(out.summary||"")}</p><h3>Weak topics</h3><ul>${(out.weakTopics||[]).map(x=>`<li>${esc(x)}</li>`).join("")}</ul><h3>Possible mistake patterns</h3><ul>${(out.mistakePatterns||[]).map(x=>`<li>${esc(x)}</li>`).join("")}</ul><h3>Next steps</h3><ol>${(out.nextSteps||[]).map(x=>`<li>${esc(x)}</li>`).join("")}</ol>`;
 }catch(e){$("aiAnalysis").textContent="Analysis error: "+e.message}finally{$("analysisBtn").disabled=false}
}
function renderHome(){const h=loadStore().history; $("testCount").textContent=h.length;$("avgScore").textContent=h.length?Math.round(h.reduce((a,x)=>a+x.score,0)/h.length):"—";const attempted=h.reduce((a,x)=>a+x.correct+x.wrong,0),correct=h.reduce((a,x)=>a+x.correct,0);$("accuracy").textContent=attempted?Math.round(correct/attempted*100)+"%":"—";$("recentTests").innerHTML=h.length?h.slice(0,5).map(x=>`<div class="qitem"><b>${esc(x.subject)}</b> · ${x.score} marks <span class="small">· ${new Date(x.date).toLocaleDateString()}</span></div>`).join(""):"No tests yet."}
function clearData(){if(confirm("Delete all saved questions and test history from this browser?")){localStorage.removeItem(STORE);renderHome();alert("Local app data cleared.")}}
init();