// Convert a settled player snapshot into a visual work cycle. No resource mutations.
export const trades={
 food:['Fields',110,'#b64125','Harvesting','grain'],
 stone:['Quarry',810,'#284b79','Quarrying','stone'],
 timber:['Forest',942,'#186044','Chopping','timber'],
 ore:['Mine',680,'#693779','Mining','ore'],
 idle:['Idle',405,'#8d5f36','Resting','']
};
export function roster(m){
 const jobs=[];
 for(const c of m.crews)for(let i=0;i<c.villagers;i++)jobs.push(c.res);
 while(jobs.length<m.villagers)jobs.push('idle');
 return jobs;
}
export function worker(job,i,time,hungry){
 const paused=hungry&&job!=='food'&&job!=='idle';
 const end=trades[job][1]+(i%3-1)*18;
 const phase=(time/16+i*.317+.38)%1;
 const u=phase<.32?phase/.32:phase<.61?1:Math.max(0,1-(phase-.61)/.32);
 const active=!paused&&job!=='idle';
 const x=active?505+(end-505)*u:275+(i*67)%300+Math.sin(time*.55+i)*28;
 const y=active?372+10*Math.sin(x*.012)+i%3*10-50*u**5:420+i%3*9;
 const state=paused?'Waiting for food':!active?'Unassigned':phase<.32?'Heading out':phase<.61?trades[job][3]:phase<.93?'Carrying '+trades[job][4]:'Unloading';
 return {job,x,y,i,state,work:active&&phase>=.32&&phase<.61,load:active&&phase>=.61&&phase<.98,
   face:active?(end<505?-1:1)*(phase>=.61?-1:1):1};
}
export function output(m,job){
 if(job==='idle')return 'Choose Manage crews to assign work.';
 if(m.hungry&&job!=='food')return 'Work paused until the village has food.';
 const rate=Math.round(24*((m.income[job]||0)-(job==='food'?m.eats:0))*10)/10;
 const full=m.resources[job]>=m.storeCap&&rate>0;
 return (full?'Storage full · ':'')+'Village rate '+(rate>0?'+':'')+rate+' '+job+' per game day'+(job==='food'?' after meals':'')+' at current staffing';
}
