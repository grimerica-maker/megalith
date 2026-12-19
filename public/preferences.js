// Device settings only. Never included in a game action or save.
const key='megalithDevice';
export function validated(raw={}){
 const result={};
 for(const id of ['music','effects','ambience']){
   const n=raw?.[id];
   result[id]=Number.isFinite(n)?Math.round(Math.max(0,Math.min(100,n))):100;
 }
 result.saver=raw?.saver===true;
 return result;
}
function read(){
 try{return validated(JSON.parse(localStorage.getItem(key)));}catch{return validated();}
}
export const prefs=read();
export function change(id,value){
 Object.assign(prefs,validated({...prefs,[id]:value}));
 try{localStorage.setItem(key,JSON.stringify(prefs));}catch{}
}
export function density(w,h,dpr,saver=prefs.saver){
 if(saver)return 1;
 return Math.min(dpr||1,2,Math.max(1,Math.sqrt(3200000/Math.max(1,w*h))));
}
