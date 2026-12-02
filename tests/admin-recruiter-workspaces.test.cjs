const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const source=fs.readFileSync(path.join(__dirname,"../crm/app.js"),"utf8");
function helper(name){const match=source.match(new RegExp("function "+name+"\\([^\\n]+\\}"));assert.ok(match,name);return match[0];}
function simulate(admin,id){
 const code=helper("chooseRecruiterProfile")+"\n"+helper("openRecruiterWorkspace")+"\n"+helper("personalAllowed")+`
 let adminRecruiterProfiles=[{user_id:"a"},{user_id:"b"}],personalProfile=adminRecruiterProfiles[0],personalVersion=0,canLoad=true,user={id:"a"},route=null;
 const teamAdmin=()=>admin;const syncRecruitmentShortcuts=()=>{};const document={querySelector:()=>null};const navigate=v=>{route=v};
 openRecruiterWorkspace(id);({id:personalProfile.user_id,route,allowed:personalAllowed(),version:personalVersion})`;
 return vm.runInNewContext(code,{admin,id});
}
test("administrators can inspect another registered recruiter",()=>{const r=simulate(true,"b");assert.equal(r.id,"b");assert.equal(r.route,"personal");assert.equal(r.version,1);});
test("non-administrators cannot switch recruiter",()=>{const r=simulate(false,"b");assert.equal(r.id,"a");assert.equal(r.route,null);});
test("unknown profile cannot open a workspace",()=>{assert.equal(simulate(true,"missing").route,null);});
test("scoped reads and stale response protection remain explicit",()=>{assert.doesNotMatch(source,/q=q\.eq\("display_name","Astrid Araiza"\)/);for(const s of ['.eq("owner_user_id",profile.user_id)','.eq("recruiter_user_id",profile.user_id)','.eq("assigned_user_id",profile.user_id)','x.assigned_user_id===profile.user_id','version===personalVersion&&activeView==="personal"'])assert.ok(source.includes(s),s);});
