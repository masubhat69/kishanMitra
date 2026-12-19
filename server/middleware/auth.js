const jwt=require('jsonwebtoken');
module.exports=(...roles)=>(req,res,next)=>{
 try{
  const h=req.headers.authorization||''; if(!h.startsWith('Bearer ')) return res.status(401).json({message:'Authentication required'});
  const payload=jwt.verify(h.slice(7),process.env.JWT_SECRET); req.user=payload;
  if(roles.length&&!roles.includes(payload.role)) return res.status(403).json({message:'This account does not have permission'});
  next();
 }catch(e){return res.status(401).json({message:'Invalid or expired session'});}
};
