(() => {
  'use strict';
  const more=document.getElementById('mobile-more');
  const detail=document.getElementById('dashboard-report-details');
  const date=document.getElementById('mobile-today-date');
  const andy=document.getElementById('dashboard-andy-details');
  const colors=document.getElementById('candidate-color-legend');
  const media=window.matchMedia('(max-width: 940px)');
  const profile=document.querySelector('.executive-scope');
  const header=document.querySelector('.product-top');
  const toolbar=document.getElementById('product-toolbar');
  const profileOrigin=document.createComment('Workspace selector desktop origin');
  profile?.before(profileOrigin);
  const workspace=document.getElementById('workspace');
  const syncProfile=()=>{
    if(!profile||!header||!toolbar)return;
    if(media.matches){header.append(profile);profile.classList.add('mobile-profile-selector');}
    else{profileOrigin.after(profile);profile.classList.remove('mobile-profile-selector');}
  };
  const profileTitle=()=>{
    if(!workspace)return;const selected=workspace.selectedOptions[0];
    workspace.title=selected?.textContent??'Empresa y espacio';
    const company=document.getElementById('workspace-profile-company'),space=document.getElementById('workspace-profile-space');
    const name=selected?.dataset.organization??selected?.textContent??'';
    if(company)company.textContent=name;
    const avatar=document.getElementById('workspace-profile-avatar');
    if(avatar){const words=name.match(/[\p{L}\p{N}]+/gu)||[];avatar.textContent=(words.length>1?[...words[0]][0]+[...words[1]][0]:[...(words[0]??'')].slice(0,2).join('')).toLocaleUpperCase('es-MX')||'•';}
    if(space)space.textContent=selected?.dataset.spaceName??'';
  };
  if(workspace){new MutationObserver(profileTitle).observe(workspace,{childList:true,subtree:true,characterData:true});workspace.addEventListener('change',profileTitle);}

  if(!more || !detail || !date) return;
  document.body.classList.add('mobile-pro-ready');
  date.textContent=new Intl.DateTimeFormat('es-MX',{weekday:'short',day:'numeric',month:'short',timeZone:'America/Mexico_City'}).format(new Date());
  const close=()=>{more.open=false};
  const syncCandidate=()=>{
    if(!colors)return;
    const heading=document.querySelector('.candidate-list-heading'),portfolio=document.querySelector('.candidate-cartridge'),filters=heading?.querySelector('.executive-filters'),states=document.getElementById('candidate-states'),focus=document.getElementById('vacancy-focus'),search=filters?.querySelector('.candidate-filter-search');
    if(!heading||!portfolio||!filters||!states||!focus||!search)return;
    colors.open=!media.matches;
    if(media.matches){heading.insertBefore(filters,states);filters.prepend(search);portfolio.append(colors);}
    else{heading.insertBefore(colors,states);heading.append(filters);filters.append(search);}
  };
  const sync=()=>{detail.open=!media.matches;if(andy)andy.open=!media.matches;syncCandidate();syncProfile();profileTitle();close()};
  sync();media.addEventListener?.('change',sync);
  function active(){
    const summary=more.querySelector('summary');
    const selected=more.querySelector('.mobile-more-sheet a[aria-current]');
    if(selected)summary.dataset.active='true';else delete summary.dataset.active;
  }
  const observer=new MutationObserver(active);
  observer.observe(more,{subtree:true,attributes:true,attributeFilter:['aria-current']});
  active();
  document.getElementById('mobile-more-close').addEventListener('click',()=>{close();more.querySelector('summary').focus()});
  more.addEventListener('click',e=>{
    const action=e.target.closest('[data-mobile-action]');
    if(action){close();document.getElementById(action.dataset.mobileAction)?.click();return;}
    if(e.target.closest('a[href^="#"]'))close();
  });
  document.addEventListener('click',e=>{if(more.open&&!more.contains(e.target))close()});
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&more.open){close();more.querySelector('summary').focus()}});
  window.addEventListener('popstate',close);
  window.addEventListener('hashchange',close);
  // Private detail is never cached here. Collapse on workspace changes, refresh/logout or tab switch.
  document.getElementById('workspace')?.addEventListener('change',()=>{if(media.matches){detail.open=false;if(andy)andy.open=false}close()});
  document.getElementById('logout')?.addEventListener('click',()=>{if(media.matches){detail.open=false;if(andy)andy.open=false}close()});
})();
