// Shared by the editor and the server. Old proposals are ten for ten.
export const goods=['stone','food','timber'];
export const limit=30;
export function terms(o,reverse=false){
 const {give,want,give_qty=10,want_qty=10}=o;
 return reverse?{give:want,want:give,give_qty:want_qty,want_qty:give_qty}:{give,want,give_qty,want_qty};
}
export function invalidTrade(o,stock,capacity){
 const {give,want,give_qty:g,want_qty:w}=terms(o);
 if(!goods.includes(give)||!goods.includes(want)||give===want)return 'Choose two different goods.';
 if(![g,w].every(x=>Number.isInteger(x)&&x>=1&&x<=limit))return 'Choose whole amounts from 1 to '+limit+'.';
 if(stock[give]<g)return 'Need '+(g-Math.floor(stock[give]))+' more '+give+'.';
 if(stock[want]+w>capacity)return 'Make room for '+w+' '+want+'.';
 return '';
}
