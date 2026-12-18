// Give sockets and timers a turn between jobs. Never yield inside a transaction.
export function fairQueue(){
 let tail=Promise.resolve();
 return run=>{
   const result=tail.then(()=>new Promise((resolve,reject)=>setImmediate(()=>{
     try{resolve(run());}catch(e){reject(e);}
   })));
   tail=result.catch(()=>{});
   return result;
 };
}
