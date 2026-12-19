// Biratnagar wholesale reference prices for the Koshi demo. These are illustrative mock values,
// not live quotes. Replace the adapter with a verified local market feed before production.
const {normalizeCrop}=require('../utils/crop');
const crops={tomato:[55,70,90],potato:[35,45,58],cauliflower:[45,60,80],cabbage:[30,42,55],onion:[55,68,85],'leafy greens':[35,50,70],cucumber:[40,55,75],carrot:[45,60,78]};
let cache={updatedAt:new Date(),stale:false,source:'Biratnagar demo reference data',market:'Biratnagar, Morang',prices:crops};
async function refresh(){if(process.env.MARKET_MOCK!=='false'){cache={...cache,updatedAt:new Date(),stale:false,source:'Biratnagar demo reference data'};return cache;}cache={...cache,stale:true};return cache;}
function getPrices(){return cache;}
function band(crop){const key=normalizeCrop(crop);const row=cache.prices[key];return row?{crop:key,min:row[0],typical:row[1],max:row[2],source:cache.source,market:cache.market}:null;}
module.exports={refresh,getPrices,band};
