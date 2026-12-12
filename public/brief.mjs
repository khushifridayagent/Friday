const briefing=$('briefing'),readBrief=$('read-brief'),items=$('brief-items');
function updateBrief(){
 briefing.hidden=!scope.status.authenticated||!['chat','suggestions'].includes(room);
 if(briefing.hidden)items.replaceChildren();
}
new MutationObserver(updateBrief).observe($('owner'),{attributes:true,attributeFilter:['data-active']});
updateBrief();
readBrief.onclick=async()=>{
 const generation=scope.authEpoch;
 readBrief.disabled=true;
 items.replaceChildren();
 try{
  const {items:rows,trial}=await api('/api/manager/brief');
  if(generation!==scope.authEpoch||!scope.status.authenticated)return;
  if(trial?.candidate)items.append(node('p','Model trial · '+trial.stage+' · '+trial.candidate+' · last score '+(trial.latest?.score??'pending')+' / 10','hint'));
  if(!rows.length)items.append(node('p','No watches yet. Add one in Manager.','hint'));
  for(const row of rows){
   const details=node('details'),title=node('summary',row.id+' · '+row.status);
   const text=[row.id,row.branch,row.workflow,row.run?'Run '+row.run:'No run',row.checked||'No receipt',row.status,row.file?'File '+row.file:'',row.incident?'Incident '+row.incident:'',row.action].filter(Boolean).join(' · ');
   const add=node('button','Add to prompt','smalllink');add.type='button';
   add.onclick=()=>{
    if(scope.authEpoch!==generation||scope.sending)return;
    const combined=[$('prompt').value,text].filter(Boolean).join('\n');
    if(combined.length>4000)return report('Shorten the prompt before adding this receipt.','error');
    $('prompt').value=combined;add.disabled=true;add.textContent='Added';
   };
   details.append(title,node('p',text,'hint'),add);items.append(details);
  }
 }catch{if(generation===scope.authEpoch)items.textContent='Could not verify the register. Refresh your session.'}
 finally{readBrief.disabled=false}
};
