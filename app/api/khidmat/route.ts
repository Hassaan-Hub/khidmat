import { authenticate } from "../../../lib/session";
import { database } from "../../../lib/mongodb";
import { ObjectId } from "mongodb";

const fail=(error:string,status=400)=>Response.json({error},{status});
const clean=(s:unknown)=>typeof s==="string"?s.trim().slice(0,300):"";

async function handle(req:Request){
 const auth=await authenticate(req);
 if(auth instanceof Response)return auth;
 try{
 const db=await database();
 const people=db.collection("users");
 const user=await people.findOne(auth.provider==="google"?{firebaseUid:auth.id}:{_id:new ObjectId(auth.id)});
 if(!user||user.isSuspended)return fail("Account unavailable",403);
 const owner=String(user._id);
 const records=db.collection("assistance");
 await records.createIndex({requestId:1},{unique:true,sparse:true});
 const body=req.method==="POST"?await req.json():{};
 const role=user.role==="ADMIN"?"Admin":user.khidmatRole;
 if(body.action==="role"&&!role){
 if(!["Donor","Receiver","Volunteer"].includes(body.role))return fail("Invalid role");
 await people.updateOne({_id:user._id,khidmatRole:{$exists:false}},{$set:{khidmatRole:body.role}});
 return Response.json({ok:true});
 }
 if(!role)return Response.json({role:null,rows:[]});
 const now=new Date();
 const open={kind:"Donation",state:"Available",end:{$gt:now}};
 if(body.action==="create"){
 const kind=body.kind;
 if(!(role==="Donor"&&kind==="Donation"||role==="Receiver"&&["Food","Medical"].includes(kind)))return fail("Access denied",403);
 const title=clean(body.title),area=clean(body.area),address=clean(body.address),phone=clean(body.phone);
 const count=Number(body.count),start=new Date(body.start||now),end=new Date(body.end);
 const photo=body.photo||"";
 if(!title||!area||!address||!/^\+?[0-9 -]{7,18}$/.test(phone)||!Number.isInteger(count)||count<1||count>10000||!(end>now&&end>start)||
 photo&&(typeof photo!=="string"||!/^data:image\/(jpeg|png|webp);base64,[a-z0-9+/=]+$/i.test(photo)||photo.length>2800000))
 return fail("Check details, phone, servings and deadline.");
 await records.insertOne({owner,kind,title,area,address,phone,count,start,end,photo,createdAt:now,state:kind==="Donation"?"Available":"Pending"});
 }else if(body.action){
 if(typeof body.id!=="string"||!ObjectId.isValid(body.id))return fail("Invalid ID");
 const _id=new ObjectId(body.id);
 const changes:Record<string,string[]>={
 claim:["Volunteer","Available","Claimed"],pickup:["Volunteer","Claimed","Picked up"],
 drive:["Volunteer","Picked up","In transit"],deliver:["Volunteer","In transit","Delivered"],
 confirm:["Receiver","Delivered","Confirmed"],approve:["Admin","Pending","Approved"],
 reject:["Admin","Pending","Rejected"],complete:["Admin","Approved","Completed"]
 };
 const filter:Record<string,unknown>={_id};
 const patch:Record<string,unknown>={updatedAt:now};
 if(body.action==="cancel"){
 if(await records.findOne({requestId:body.id}))return fail("Already assigned",409);
 Object.assign(filter,{owner,state:{$in:["Available","Pending"]}});
 patch.state="Cancelled";
 }else{
 const change=changes[body.action];
 if(!change||change[0]!==role)return fail("Access denied",403);
 filter.state=change[1];
 patch.state=change[2];
 if(body.action==="claim"){
 Object.assign(filter,open);
 const donation=await records.findOne(filter);
 if(!donation)return fail("Already claimed",409);
 const taken=await records.distinct("requestId",{requestId:{$exists:true}});
 const family=await records.findOne({kind:"Food",state:"Pending",area:donation.area,count:{$lte:donation.count},
 end:{$gt:donation.start>now?donation.start:now},_id:{$nin:taken.map(id=>new ObjectId(id))}},{sort:{createdAt:1}});
 if(!family)return fail("No compatible family in this area yet.",409);
 patch.requestId=String(family._id);
 patch.volunteer=owner;
 }else if(role==="Volunteer")filter.volunteer=owner;
 else if(role==="Receiver")filter.owner=owner;
 else filter.kind="Medical";
 }
 if(body.action==="confirm"){
 if(!await records.findOne({_id,owner,kind:"Food"}))return fail("Unknown request",404);
 delete filter._id;
 delete filter.owner;
 filter.requestId=body.id;
 }
 const result=await records.updateOne(filter,{$set:patch});
 if(!result.modifiedCount)return fail("Already updated or unavailable",409);
 }
 const query=role==="Admin"?{}:role==="Volunteer"?{$or:[open,{volunteer:owner}]}:{owner};
 const entries=await records.find(query).sort({createdAt:-1}).limit(80).toArray();
 const ids=entries.map(e=>String(e._id));
 const related=await records.find({$or:[{requestId:{$in:ids}},{_id:{$in:entries.filter(e=>e.requestId).map(e=>new ObjectId(e.requestId))}}]}).toArray();
 const rows=entries.map(e=>{
 const active=e.volunteer===owner&&["Claimed","Picked up","In transit"].includes(e.state);
 const family=related.find(r=>String(r._id)===e.requestId);
 const linked=related.find(r=>r.requestId===String(e._id));
 return {destination:active&&family?family.address+" · "+family.phone:undefined,id:String(e._id),kind:e.kind,title:e.title,count:e.count,area:e.area,photo:e.photo,
 start:e.start,end:e.end,state:linked?.state??(["Available","Pending"].includes(e.state)&&e.end<=now?"Expired":e.state),
 contact:e.owner===owner||active||role==="Admin"?e.address+" · "+e.phone:undefined};
 });
 return Response.json({role,rows},{headers:{"Cache-Control":"no-store"}});
 }catch{return fail("Could not access Khidmat. Try again.",503)}
}
export {handle as GET,handle as POST};
