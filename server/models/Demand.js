const mongoose=require('mongoose');
const schema=new mongoose.Schema({
 vendor:{type:mongoose.Schema.Types.ObjectId,ref:'User',required:true},
 crop:{type:String,required:true,trim:true}, quantityKg:{type:Number,required:true,min:1},
 targetPricePerKg:{type:Number,min:0,default:null}, district:{type:String,default:'Morang'},
 notes:{type:String,trim:true,default:''}, status:{type:String,enum:['open','fulfilled','cancelled'],default:'open'}
},{timestamps:true});
module.exports=mongoose.model('Demand',schema);
