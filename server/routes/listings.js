const router=require('express').Router(), Listing=require('../models/Listing'),auth=require('../middleware/auth'),{createListing}=require('../services/listingService');
const multer=require('multer'),path=require('path'),fs=require('fs');
const storage=multer.diskStorage({destination:(r,f,cb)=>cb(null,path.join(__dirname,'../uploads')),filename:(r,f,cb)=>cb(null,Date.now()+'-'+Math.random().toString(36).slice(2)+path.extname(f.originalname).toLowerCase())});
const upload=multer({storage,limits:{fileSize:5*1024*1024},fileFilter:(r,f,cb)=>cb(null,/^image\/(jpeg|png|webp)$/.test(f.mimetype))});
router.get('/',async(req,res)=>{try{const q={status:'active'};if(req.query.crop)q.crop=new RegExp(req.query.crop,'i');if(req.query.district)q.district=req.query.district;if(req.query.maxPrice&&Number.isFinite(Number(req.query.maxPrice)))q.pricePerKg={$lte:Number(req.query.maxPrice)};if(req.query.maxDistanceKm&&Number.isFinite(Number(req.query.maxDistanceKm)))q.roadDistanceKm={$lte:Number(req.query.maxDistanceKm)};const items=await Listing.find(q).populate('farmer','name district municipality').sort({createdAt:-1});res.json(items);}catch(e){res.status(500).json({message:e.message});}});
router.get('/:id',async(req,res)=>{try{const item=await Listing.findById(req.params.id).populate('farmer','name district municipality phone');if(!item)return res.status(404).json({message:'Listing not found'});res.json(item);}catch(e){res.status(400).json({message:'Invalid listing id'});}});
router.post('/',auth('farmer'),upload.single('image'),async(req,res)=>{try{
const {item}=await createListing({farmerId:req.user.id,input:req.body,imagePath:req.file?'/uploads/'+req.file.filename:'',source:'web',io:req.app.get('io')});
res.status(201).json(item);
}catch(e){res.status(e.status||400).json({message:e.message});}});
router.get('/mine/all',auth('farmer'),async(req,res)=>res.json(await Listing.find({farmer:req.user.id}).sort({createdAt:-1})));
router.patch('/:id',auth('farmer'),async(req,res)=>{const item=await Listing.findOne({_id:req.params.id,farmer:req.user.id});if(!item)return res.status(404).json({message:'Listing not found'});if(req.body.status&&['active','cancelled'].includes(req.body.status))item.status=req.body.status;await item.save();res.json(item);});
module.exports=router;
