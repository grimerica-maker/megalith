// Use the same eligibility rules for the archive preview and the actual dig.
// Old monuments have no designated tablets and retain their discovery order.
export function inherit(tree,stage,known,site,scroll=false){
 const choices=[...(site.bequest?.tablets||[]),...site.tech];
 const result=[];
 const learned=k=>known.includes(k)||result.includes(k);
 for(let i=0;i<1+Number(!!site.archive)+Number(scroll);i++){
   const k=choices.find(k=>site.tech.includes(k)&&Object.hasOwn(tree,k)&&!learned(k)
      &&stage>=tree[k][0]&&(!tree[k][1]||learned(tree[k][1])));
   if(!k)break;
   result.push(k);
 }
 return result;
}
