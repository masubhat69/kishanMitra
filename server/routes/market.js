const router=require('express').Router(),market=require('../services/market'),{assess,shelfLife}=require('../services/spoilage');
router.get('/prices',async(req,res)=>res.json(market.getPrices()));
router.get('/prices/:crop',async(req,res)=>{const row=market.band(req.params.crop);if(!row)return res.status(404).json({message:'No price data for this crop'});res.json({...row,updatedAt:market.getPrices().updatedAt,stale:market.getPrices().stale});});
router.post('/spoilage',async(req,res)=>{const {crop,harvestDate,distanceKm}=req.body;if(!crop||!harvestDate||!Number.isFinite(Number(distanceKm))||Number(distanceKm)<0)return res.status(400).json({message:'Valid crop, harvest date and distance are required'});res.json(assess(crop,harvestDate,distanceKm));});
router.get('/districts',async(req,res)=>res.json(require('./auth').districts));
module.exports=router;
