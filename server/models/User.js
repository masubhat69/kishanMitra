const mongoose=require('mongoose');
const UserSchema=new mongoose.Schema({
 name:{type:String,required:true,trim:true}, phone:{type:String,required:true,unique:true,trim:true},
 email:{type:String,lowercase:true,trim:true,sparse:true}, password:{type:String,required:true,select:false},
 role:{type:String,enum:['farmer','vendor'],required:true}, district:{type:String,required:true},
 municipality:{type:String,default:''}, address:{type:String,default:''}, businessName:{type:String,default:''},
 language:{type:String,enum:['en','ne'],default:'ne'}
},{timestamps:true});
module.exports=mongoose.model('User',UserSchema);
