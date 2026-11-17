import {chromium,devices} from '@playwright/test';
import {readFile,writeFile} from 'node:fs/promises';
import {parseEnv} from 'node:util';
const fixture=JSON.parse(await readFile('.local/load-representative.json','utf8'));
const config=parseEnv(await readFile('.local/load-app.env','utf8'));
if(fixture.projectRef!=='sbbkhwkbhnylhnpsriru' || fixture.phase!=='seeded' || config.APP_ORIGIN!=='https://quizforge-load-test-showns-projects.vercel.app')throw new Error('Controlled load fixture/target required.');
const user=fixture.users.at(-1);
const label=process.argv[2]??'worker';if(!/^[a-z][a-z0-9-]{0,30}$/.test(label))throw new Error('Specify a proof label.');
const browser=await chromium.launch();
try{
    const context=await browser.newContext({...devices['Pixel 7']});const page=await context.newPage();
    // Scope the deployment bypass to this origin, including its static assets.
    await page.route('**/*',route=>route.continue({headers:{...route.request().headers(),...(new URL(route.request().url()).origin===config.APP_ORIGIN?{'x-vercel-protection-bypass':config.VERCEL_AUTOMATION_BYPASS_SECRET}:{})}}));
    await page.goto(config.APP_ORIGIN+'/sign-in');await page.getByLabel('Email',{exact:true}).fill(user.email);await page.getByLabel('Password',{exact:true}).fill(user.password);await page.getByRole('button',{name:'Sign in',exact:true}).click();await page.waitForURL('**/dashboard');
    await page.goto(config.APP_ORIGIN+'/quizzes/new');await page.getByLabel('JSON source',{exact:true}).waitFor();
    async function source(value,paste=false){
        const field=page.getByLabel('JSON source',{exact:true});if(!await field.isVisible())await page.getByText('Original JSON source',{exact:true}).click();
        if(paste){const intercepted=await field.evaluate((element,text)=>{element.focus();element.setSelectionRange(0,element.value.length);const clipboard=new DataTransfer();clipboard.setData('text/plain',text);return !element.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:clipboard}));},value);if(!intercepted)throw new Error('Large paste was not intercepted.');}
        else await field.fill(value,{timeout:30000});
    }
    const cdp=await context.newCDPSession(page);await cdp.send('Emulation.setCPUThrottlingRate',{rate:4});
    const ordinary={schemaVersion:1,questions:Array.from({length:100},(_,i)=>({text:`Question ${i+1} বাংলা\n\n\`\`\`js\nconst n = ${i};\n\`\`\``,options:['First','Second','Third'],correctAnswerIndex:i%3,explanation:'A stored explanation.'}))};
    const boundary=structuredClone(ordinary);
    for(const q of boundary.questions){q.text='Q'.repeat(10000);q.explanation='E'.repeat(8000);q.options=['A'.repeat(1000),'B'.repeat(1000),'Third'];}
    const targetBytes=2*1024*1024;let extra=targetBytes-Buffer.byteLength(JSON.stringify(boundary));
    for(const q of boundary.questions){const n=Math.min(Math.max(0,extra),10000-q.explanation.length);q.explanation+='E'.repeat(n);extra-=n;}
    if(extra!==0 || Buffer.byteLength(JSON.stringify(boundary))!==targetBytes)throw new Error('Boundary fixture size mismatch.');
    const measurements=[];
    for(const [name,document]of [['100_questions',ordinary],['exact_2MiB',boundary]]){
        for(let sample=0;sample<3;sample++){
            await source('');
            await page.evaluate(()=>{window.__qfTiming={started:null,paint:null};const capture=event=>{if(event.target?.getAttribute('aria-label')!=='JSON source')return;window.__qfTiming.started=performance.now();requestAnimationFrame(()=>requestAnimationFrame(()=>{window.__qfTiming.paint=performance.now();}));window.removeEventListener('input',capture,true);window.removeEventListener('paste',capture,true);};window.addEventListener('input',capture,true);window.addEventListener('paste',capture,true);});
            await source(JSON.stringify(document),name==='exact_2MiB');
            await page.waitForFunction(()=>window.__qfTiming?.paint!==null,undefined,{timeout:30000});
            await page.getByRole('button',{name:'Review and edit questions',exact:true}).waitFor({state:'visible',timeout:30000});
            if(!(await page.getByRole('button',{name:'Review and edit questions',exact:true}).isEnabled()))throw new Error('Boundary import was not valid.');
            measurements.push({fixture:name,sample,serializedBytes:Buffer.byteLength(JSON.stringify(document)),inputToPaintMs:await page.evaluate(()=>window.__qfTiming.paint-window.__qfTiming.started),validationReadyMs:await page.evaluate(()=>performance.now()-window.__qfTiming.started)});
        }
    }
    const before=await page.getByLabel('JSON source',{exact:true}).inputValue();
    await source(' '.repeat(2*1024*1024+1),true);
    if(await page.getByLabel('JSON source',{exact:true}).inputValue()!==before || !(await page.getByText('Import exceeds 2 MiB. Existing source retained.',{exact:true}).isVisible()))throw new Error('Oversize paste did not preserve the draft.');
    // Changing the source cancels large work; an obsolete invalid result must
    // never replace the final valid source or authorize a stale document.
    await source(JSON.stringify({...boundary,schemaVersion:2}),true);
    await source(JSON.stringify(ordinary));
    await page.getByRole('button',{name:'Review and edit questions',exact:true}).waitFor({state:'visible'});
    await page.waitForTimeout(8000);
    if(!(await page.getByRole('button',{name:'Review and edit questions',exact:true}).isEnabled()))throw new Error('Stale validation replaced the latest source.');
    await page.evaluate(()=>{window.__qfOriginalWorker=window.Worker;window.Worker=function(){throw new Error('Controlled unavailable worker.');};});
    await source(JSON.stringify(boundary),true);
    await page.getByText('Background validation is unavailable.',{exact:false}).waitFor();
    if(await page.getByLabel('JSON source',{exact:true}).inputValue()!==JSON.stringify(boundary))throw new Error('Unavailable worker lost the source.');
    await page.evaluate(()=>{window.Worker=window.__qfOriginalWorker;});
    const proof={verifiedAt:new Date().toISOString(),hosted:true,deviceEmulation:'Pixel 7 / Chromium',cpuThrottle:4,physicalPhone:false,measurements,oversizePreservesDraft:true,staleValidationDiscarded:true,unavailableWorkerRetainsDraft:true,ordinary100QuestionsUnder1Second:measurements.filter(m=>m.fixture==='100_questions').every(m=>m.inputToPaintMs<=1000),allInputsPaintUnder1Second:measurements.every(m=>m.inputToPaintMs<=1000)};
    await writeFile(`.local/import-performance-${label}-proof.json`,JSON.stringify(proof,null,2)+'\n',{flag:'wx',mode:0o600});console.log(JSON.stringify(proof));
}catch{console.error('Hosted import performance proof incomplete; private details withheld.');process.exitCode=1;}finally{await browser.close();}
