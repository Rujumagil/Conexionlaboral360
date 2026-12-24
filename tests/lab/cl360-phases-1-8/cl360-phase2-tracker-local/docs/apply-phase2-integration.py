"""Candidate integration patch: invoke only in a local CL360 review checkout, never prod."""
from pathlib import Path
import re
import sys

repo = Path(sys.argv[1])
js = repo/'saas/recruiter/recruiter.js'
html = repo/'saas/recruiter/index.html'
base = js.read_text()
page = html.read_text()
old = "detail.append(meta);actions.append(detail);body.append(tr);"
new = """detail.append(meta);actions.append(detail);body.append(tr);
  if(window.cl360CandidateTracker){
   const tracker=document.createElement('section');tracker.className='cl360-tracker';tracker.hidden=true;tracker.setAttribute('aria-label','Seguimiento de la postulación');meta.prepend(tracker);
   let trackerOpen=false;
   const refreshTracker=()=>{summary.setAttribute('aria-expanded',String(detail.open));tracker.hidden=!detail.open;if(detail.open===trackerOpen)return;trackerOpen=detail.open;
    if(detail.open)void window.cl360CandidateTracker.load(tracker,{application:r,context:()=>({user,workspace,area:activeWorkbench}),rpc:(name,args)=>client.rpc(name,args),visible:()=>detail.open&&!$('content').hidden&&!$('recruiter-nav').hidden});
    else window.cl360CandidateTracker.clear(tracker);
   };detail.ontoggle=refreshTracker;if(detail.open)refreshTracker();
  }"""
assert base.count(old)==1 and 'window.cl360CandidateTracker' not in base, 'Anchor changed or already integrated; review manually'
tag = re.compile(r'<script src="recruiter\.js\?v=([a-zA-Z0-9._-]+)" defer></script>')
assert len(tag.findall(page))==1 and 'candidate-tracker.js' not in page, 'Anchor changed or already integrated'
patched = base.replace(old,new)
patched_page = tag.sub(lambda m: '<link rel="stylesheet" href="candidate-tracker.css?v=1"><script src="candidate-tracker.js?v=1" defer></script><script src="recruiter.js?v='+m.group(1)+'-tracker1" defer></script>',page)
# No writes until both anchors validate.
js.write_text(patched)
html.write_text(patched_page)
