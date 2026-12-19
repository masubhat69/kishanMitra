const {normalizeCrop}=require('../utils/crop');
const shelfLife={tomato:7,potato:30,cauliflower:5,cabbage:10,onion:30,'leafy greens':3,cucumber:6,carrot:21};
function assess(crop,harvestDate,distanceKm){
 const life=shelfLife[normalizeCrop(crop)]||5, age=Math.max(0,(Date.now()-new Date(harvestDate).getTime())/86400000);
 const travel=Math.max(0,Number(distanceKm)||0)/25/24, remaining=life-age-travel;
 const risk=remaining<=1?'High':remaining<=Math.max(2,life*.3)?'Medium':'Low';
 return {risk,remainingDays:Number(remaining.toFixed(1)),estimatedTravelHours:Number((travel*24).toFixed(1)),
 reason: risk==='Low'?'Estimated shelf life remains adequate for transit.':risk==='Medium'?'Transit may use a significant part of the remaining shelf life.':'Spoilage is likely before or soon after arrival; reconsider this route or harvest batch.',
 reasonNe:risk==='Low'?'ढुवानीका लागि अनुमानित भण्डारण अवधि पर्याप्त छ।':risk==='Medium'?'ढुवानीमा बाँकी भण्डारण अवधिको ठूलो भाग खर्च हुन सक्छ।':'गन्तव्यमा पुग्नुअघि वा पुगेपछि छिट्टै बिग्रन सक्छ।'};
}
module.exports={assess,shelfLife};
