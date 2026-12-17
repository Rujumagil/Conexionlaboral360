const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs');
const {pathToFileURL}=require('node:url');
let lib;try{lib=require('playwright-core')}catch{lib=require('playwright')}
(async()=>{
 const executable=process.env.CHROME_PATH||['/usr/bin/google-chrome','/usr/bin/chromium'].find(p=>fs.existsSync(p));
 const browser=await lib.chromium.launch({...(executable?{executablePath:executable}:{}),headless:true,args:['--no-sandbox']});
 try{
 const page=await browser.newPage({viewport:{width:1200,height:850}});
 await page.route('https://cdn.jsdelivr.net/**',route=>route.fulfill({status:200,contentType:'application/javascript',body:''}));
 await page.addInitScript(()=>{
 const rows={a:[{id:'r1',name:'<img src=x onerror=alert(1)>',role:'recruiter',status:'active',can_suspend:true}],b:[{id:'r2',name:'B Team',role:'admin',status:'active',can_suspend:false}]};
 const session={user:{id:'mock-admin'}};
 window.supabase={createClient:()=>({auth:{onAuthStateChange:()=>{},getSession:async()=>({data:{session}}),signOut:async()=>({error:null})},rpc:async(name,p)=>{
  if(name==='cl360_saas_my_workspaces')return {data:[{id:'a',organization:'Empresa A',name:'Equipo',role:'owner'},{id:'b',organization:'Empresa B',name:'Equipo',role:'admin'},{id:'c',organization:'Empresa C',name:'Equipo',role:'recruiter'}]};
  if(name==='cl360_saas_team_snapshot')return {data:{workspace_id:p.p_workspace,members_total:rows[p.p_workspace].length,members:rows[p.p_workspace],invitations_total:0,invitations:[]}};
  if(name==='cl360_saas_suspend_member'){if(p.p_workspace!=='a'||p.p_target!=='r1')return {error:true};rows.a[0].status='inactive';rows.a[0].can_suspend=false;return {data:true};}
  return {error:true};
 }})};
 });
 await page.goto(pathToFileURL(path.resolve(__dirname,'../saas/team/index.html')).href);
 await page.waitForFunction(()=>document.querySelector('#members').textContent.includes('onerror'));
 assert.equal(await page.locator('#workspace option').count(),2);
 assert.equal(await page.locator('#members img').count(),0);
 await page.locator('#search').fill('no existe');
 await page.getByText('Sin miembros que coincidan.').waitFor();
 await page.locator('#search').clear();
 page.once('dialog',dialog=>dialog.accept());
 await page.getByRole('button',{name:'Suspender'}).click();
 await page.getByText('Inactivo',{exact:true}).waitFor();
 await page.locator('#workspace').selectOption('b');
 await page.getByText('B Team',{exact:true}).waitFor();
 assert.equal(await page.locator('#members').getByText('onerror',{exact:false}).count(),0);
 await page.setViewportSize({width:390,height:844});
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 await page.getByRole('button',{name:'Cerrar sesión'}).click();
 await page.getByRole('button',{name:'Iniciar sesión'}).waitFor();
 assert.equal(await page.locator('#members tr').count(),0);
 console.log('PASS: workspace filtering, safe text, search, suspension, switch, mobile width, logout cleanup');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
