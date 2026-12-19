const router=require('express').Router(), bcrypt=require('bcryptjs'),jwt=require('jsonwebtoken'),User=require('../models/User');
const districts=['Bhojpur','Dhankuta','Ilam','Jhapa','Khotang','Morang','Okhaldhunga','Panchthar','Sankhuwasabha','Solukhumbu','Sunsari','Taplejung','Terhathum','Udayapur'];
router.post('/register',async(req,res)=>{try{
 let {name,phone,email,password,role,district,municipality,businessName,language}=req.body;
 if(!name||!phone||!password||password.length<8||!['farmer','vendor'].includes(role)||!districts.includes(district))return res.status(400).json({message:'Enter valid details. Password must be at least 8 characters.'});
 const exists=await User.findOne({phone});if(exists)return res.status(409).json({message:'Phone number already registered'});
 const user=await User.create({name,phone,email,password:await bcrypt.hash(password,12),role,district,municipality,businessName,language});
 const token=jwt.sign({id:user.id,role:user.role},process.env.JWT_SECRET,{expiresIn:'7d'});
 res.status(201).json({token,user:{id:user.id,name,phone,role,district,municipality,businessName,language}});
 }catch(e){res.status(500).json({message:'Could not create account',error:e.message});}});
router.post('/login',async(req,res)=>{try{const {phone,password}=req.body;const user=await User.findOne({phone}).select('+password');if(!user||!await bcrypt.compare(password||'',user.password))return res.status(401).json({message:'Incorrect phone or password'});
 const token=jwt.sign({id:user.id,role:user.role},process.env.JWT_SECRET,{expiresIn:'7d'});res.json({token,user:{id:user.id,name:user.name,phone:user.phone,role:user.role,district:user.district,municipality:user.municipality,businessName:user.businessName,language:user.language}});
 }catch(e){res.status(500).json({message:'Login failed'});}});
module.exports=router;module.exports.districts=districts;
