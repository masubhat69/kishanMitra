const mongoose=require('mongoose');
const schema=new mongoose.Schema({
 farmer:{type:mongoose.Schema.Types.ObjectId,ref:'User',required:true},crop:{type:String,required:true},
 quantityKg:{type:Number,required:true,min:1},availableKg:{type:Number,required:true,min:0},
 pricePerKg:{type:Number,required:true,min:1},suggestedPrice:{min:Number,typical:Number,max:Number,source:String},
 harvestDate:{type:Date,required:true},district:{type:String,required:true},municipality:String,
 farmLocation:{type:String,trim:true,default:''},
 latitude:{type:Number,min:-90,max:90,default:null},
 longitude:{type:Number,min:-180,max:180,default:null},
 roadDistanceKm:{type:Number,default:25},
 description:String,image:String,status:{type:String,enum:['active','reserved','sold','cancelled'],default:'active'}
},{timestamps:true});
module.exports=mongoose.model('Listing',schema);
