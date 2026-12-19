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
 logisticsFee:{type:Number,min:0,default:null},
 logisticsNote:{type:String,trim:true,default:''},
 description:String,image:String,featured:{type:Boolean,default:false},status:{type:String,enum:['active','reserved','sold','cancelled'],default:'active'},
 // Optional channel metadata for confirmed voice listings (non-breaking for existing web listings)
 source:{type:String,enum:['web','voice_call','web_voice'],default:'web'},
 voiceCallId:{type:String,default:null},
 confirmedAt:{type:Date,default:null}
},{timestamps:true});
// Guarantees idempotent voice-call listing creation while allowing multiple web listings with null voiceCallId.
schema.index({voiceCallId:1},{unique:true,partialFilterExpression:{voiceCallId:{$type:'string'}}});
module.exports=mongoose.model('Listing',schema);
