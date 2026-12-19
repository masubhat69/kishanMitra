const mongoose=require('mongoose');
const schema=new mongoose.Schema({
 listing:{type:mongoose.Schema.Types.ObjectId,ref:'Listing',required:true},vendor:{type:mongoose.Schema.Types.ObjectId,ref:'User',required:true},
 farmer:{type:mongoose.Schema.Types.ObjectId,ref:'User',required:true},quantityKg:{type:Number,required:true},
 pricePerKg:Number,totalAmount:Number,depositAmount:Number,paymentStatus:{type:String,enum:['pending','paid','failed','mock-paid'],default:'pending'},
 paymentReference:String,paymentExpiresAt:Date,spoilageRisk:Object, status:{type:String,enum:['payment_pending','confirmed','completed','cancelled'],default:'payment_pending'}
},{timestamps:true});
module.exports=mongoose.model('Order',schema);
