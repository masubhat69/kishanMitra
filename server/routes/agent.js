const router=require('express').Router();
const auth=require('../middleware/auth');
const Listing=require('../models/Listing');
const Demand=require('../models/Demand');
const CollectiveOrder=require('../models/CollectiveOrder');
const multer=require('multer');
const audioUpload=multer({storage:multer.memoryStorage(),limits:{fileSize:12*1024*1024}});
const market=require('../services/market');
const {assess}=require('../services/spoilage');
const {findMatchingDemands,computeCollectiveMatch}=require('../services/matchingService');

// Farmer selling support: transparent rule-based pricing, freshness and demand matching.
// The available Groq account models do not include a vision-capable crop model.
router.post('/farmer-assist',auth('farmer'),async(req,res)=>{
  try{
    const {crop,quantityKg,pricePerKg,harvestDate,district,municipality,roadDistanceKm,description,photoDataUrl,language='en'}=req.body;
    const band=market.band(crop||'tomato');
    const matches=await findMatchingDemands({crop,pricePerKg,fallbackTypicalPrice:band?.typical});
    const freshness=harvestDate?assess(crop||'vegetables',harvestDate,Number(roadDistanceKm)||25):null;
    res.json({agent:'Farmer Selling Support Agent',crop,confidence:'Based on farmer-provided crop name',quantityKg:Number(quantityKg)||0,suggestedPricePerKg:band?.typical||null,priceReason:band?`Biratnagar reference range: NPR ${band.min}–${band.max}/kg. This is illustrative reference data, not a live quote.`:'No reference price is available for this crop.',freshnessRisk:freshness?.risk||'Unknown',freshnessReason:freshness?.reason||'Add a harvest date for an estimate.',ruleBasedFreshness:freshness,buyerMatches:matches,nextActions:['Review crop and quantity','Confirm the market price with a local buyer','Review freshness and delivery distance','Approve any offer before sending'],imageAnalysisUnavailable:Boolean(photoDataUrl),notice:photoDataUrl?'Your current Groq model list has no vision model, so the uploaded photo was not identified. Choose the crop manually.':'Crop is based on the information you entered.',requiresFarmerApproval:true});
  }catch(e){console.error('[farmer-agent]',e.message);res.status(502).json({message:'Farmer selling support could not complete: '+e.message});}
});
// Groq model available in the user's account: Whisper large-v3 for speech-to-text.
router.post('/transcribe',auth(),audioUpload.single('audio'),async(req,res)=>{
  try{
    if(!req.file)return res.status(400).json({message:'Upload an audio recording first.'});
    if(!process.env.GROQ_API_KEY)return res.status(503).json({message:'Add GROQ_API_KEY to server/.env.'});
    const form=new FormData();form.append('file',new Blob([req.file.buffer],{type:req.file.mimetype||'audio/webm'}),req.file.originalname||'speech.webm');form.append('model',process.env.GROQ_SPEECH_MODEL||'whisper-large-v3');form.append('response_format','json');form.append('language',req.body.language==='ne'?'ne':'en');
    const response=await fetch('https://api.groq.com/openai/v1/audio/transcriptions',{method:'POST',headers:{Authorization:`Bearer ${process.env.GROQ_API_KEY}`},body:form});const data=await response.json();if(!response.ok)throw new Error(data.error?.message||'Groq transcription failed');res.json({text:data.text||'',model:process.env.GROQ_SPEECH_MODEL||'whisper-large-v3'});
  }catch(e){res.status(502).json({message:e.message});}
});

// Weekly collective cycle summary aggregated from real open demands & active listings
router.get('/collective-cycle',auth('vendor'),async(req,res)=>{
  try{
    const now=new Date();
    const day=now.getUTCDay();
    const daysUntilSunday=(7-day)%7||7;
    const cycleEndsAt=new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),now.getUTCDate()+daysUntilSunday,18,14,59));
    const [openDemands,activeListings,myProposals]=await Promise.all([
      Demand.find({status:'open'}).populate('vendor','name businessName district').lean(),
      Listing.find({status:'active',availableKg:{$gt:0}}).lean(),
      CollectiveOrder.find({vendor:req.user.id}).lean()
    ]);
    const byCrop=new Map();
    for(const d of openDemands){
      const key=String(d.crop||'').trim().toLowerCase();
      if(!key)continue;
      const entry=byCrop.get(key)||{crop:d.crop,demandKg:0,supplyKg:0,demandCount:0,listingCount:0,districts:new Set()};
      entry.demandKg+=Number(d.quantityKg)||0;
      entry.demandCount+=1;
      if(d.district)entry.districts.add(d.district);
      byCrop.set(key,entry);
    }
    for(const l of activeListings){
      const key=String(l.crop||'').trim().toLowerCase();
      if(!key)continue;
      const entry=byCrop.get(key)||{crop:l.crop,demandKg:0,supplyKg:0,demandCount:0,listingCount:0,districts:new Set()};
      entry.supplyKg+=Number(l.availableKg)||0;
      entry.listingCount+=1;
      if(l.district)entry.districts.add(l.district);
      byCrop.set(key,entry);
    }
    const opportunities=Array.from(byCrop.values())
      .filter(x=>x.demandKg>0||x.supplyKg>0)
      .map(x=>({...x,districts:Array.from(x.districts)}))
      .sort((a,b)=>(b.demandKg+b.supplyKg)-(a.demandKg+a.supplyKg));
    res.json({
      cycleEndsAt:cycleEndsAt.toISOString(),
      opportunities,
      proposalCount:myProposals.length
    });
  }catch(e){res.status(500).json({message:e.message});}
});

// Collective selling coordinator: combines compatible active listings for one vendor demand.
router.post('/collective-match',auth('vendor'),async(req,res)=>{
  try{
    const demand=await Demand.findOne({_id:req.body.demandId,vendor:req.user.id,status:'open'}).lean();
    if(!demand)return res.status(404).json({message:'Open buying request not found.'});
    const result=await computeCollectiveMatch({demand,excludeFarmerId:req.user.id});
    res.json(result);
  }catch(e){res.status(400).json({message:e.message});}
});
router.post('/collective-proposals',auth('vendor'),async(req,res)=>{
  try{
    const {demandId,participants}=req.body;const demand=await Demand.findOne({_id:demandId,vendor:req.user.id,status:'open'});
    if(!demand)return res.status(404).json({message:'Open buying request not found.'});
    if(!Array.isArray(participants)||!participants.length)return res.status(400).json({message:'No farmers selected.'});
    const ids=participants.map(p=>p.listingId);const listings=await Listing.find({_id:{$in:ids},status:'active'});
    if(listings.length!==participants.length)return res.status(409).json({message:'One or more listings are no longer available. Run matching again.'});
    const byId=new Map(listings.map(x=>[String(x._id),x]));let total=0;const rows=[];
    for(const p of participants){const l=byId.get(String(p.listingId)),qty=Number(p.quantityKg);if(!l||String(l.farmer)!==String(p.farmerId)||!Number.isFinite(qty)||qty<=0||qty>l.availableKg||l.crop.toLowerCase()!==demand.crop.toLowerCase())return res.status(409).json({message:'A selected farmer listing changed. Please run matching again.'});rows.push({farmer:l.farmer,listing:l._id,quantityKg:qty});total+=qty;}
    if(total<demand.quantityKg)return res.status(400).json({message:`Collective quantity is short by ${demand.quantityKg-total} kg.`});
    const proposal=await CollectiveOrder.create({vendor:req.user.id,crop:demand.crop,requestedKg:demand.quantityKg,totalKg:total,participants:rows});
    const full=await CollectiveOrder.findById(proposal._id).populate('vendor','name businessName').populate('participants.farmer','name district').populate('participants.listing','crop pricePerKg');
    for(const p of rows)req.app.get('io').to('user:'+String(p.farmer)).emit('collective:approval-request',{id:proposal.id,crop:demand.crop,quantityKg:p.quantityKg});
    res.status(201).json(full);
  }catch(e){res.status(400).json({message:e.message});}
});
router.get('/collective-proposals/mine',auth(),async(req,res)=>{
  const q=req.user.role==='vendor'?{vendor:req.user.id}:{'participants.farmer':req.user.id};
  const rows=await CollectiveOrder.find(q).populate('vendor','name businessName').populate('participants.farmer','name district').populate('participants.listing','crop pricePerKg').sort({createdAt:-1});res.json(rows);
});

router.patch('/collective-proposals/:id/confirm',auth('vendor'),async(req,res)=>{
  const proposal=await CollectiveOrder.findOne({_id:req.params.id,vendor:req.user.id});if(!proposal)return res.sendStatus(404);
  if(proposal.status!=='ready_for_vendor_confirmation')return res.status(409).json({message:'Every farmer must approve before confirmation.'});
  const reserved=[];
  for(const p of proposal.participants){const listing=await Listing.findOneAndUpdate({_id:p.listing,status:'active',availableKg:{$gte:p.quantityKg}},{$inc:{availableKg:-p.quantityKg}},{new:true});if(!listing){for(const x of reserved)await Listing.updateOne({_id:x.listing},{$inc:{availableKg:x.quantityKg},$set:{status:'active'}});proposal.status='cancelled';await proposal.save();return res.status(409).json({message:'A farmer listing changed before confirmation. The collective order was cancelled; please run matching again.'});}reserved.push({listing:p.listing,quantityKg:p.quantityKg});if(listing.availableKg<=0){listing.status='sold';await listing.save();}}
  proposal.status='confirmed';await proposal.save();const full=await CollectiveOrder.findById(proposal._id).populate('vendor','name businessName').populate('participants.farmer','name district').populate('participants.listing','crop pricePerKg');for(const p of proposal.participants)req.app.get('io').to('user:'+String(p.farmer)).emit('collective:confirmed',{id:proposal.id});res.json(full);
});
router.patch('/collective-proposals/:id/approval',auth('farmer'),async(req,res)=>{
  if(!['accepted','declined'].includes(req.body.approval))return res.status(400).json({message:'Choose accepted or declined.'});
  const proposal=await CollectiveOrder.findOne({_id:req.params.id,'participants.farmer':req.user.id});if(!proposal)return res.sendStatus(404);
  const p=proposal.participants.find(x=>String(x.farmer)===req.user.id);if(p.approval!=='pending')return res.status(409).json({message:'You have already responded.'});
  p.approval=req.body.approval;if(req.body.approval==='declined')proposal.status='cancelled';else if(proposal.participants.every(x=>x.approval==='accepted'))proposal.status='ready_for_vendor_confirmation';await proposal.save();
  req.app.get('io').to('user:'+String(proposal.vendor)).emit('collective:approval-updated',{id:proposal.id,status:proposal.status});res.json(proposal);
});

module.exports=router;
