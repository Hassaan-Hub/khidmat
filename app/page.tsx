"use client";
import {useState,useEffect} from "react";
import {HandHeart,Utensils,HeartPulse,Bike,MapPin,Truck,Sparkles,ChartNoAxesCombined,ArrowUpRight,ArrowRight} from "lucide-react";
import Account,{apiFetch} from "./Account";
import "./khidmat.css";

const services=["Donate food","Request food","Medical help","Volunteer","Nearby pickups","Track delivery","Smart match","Community impact"];
const icons=[Utensils,HandHeart,HeartPulse,Bike,MapPin,Truck,Sparkles,ChartNoAxesCombined];
const actions:Record<string,Record<string,string>>={
 Volunteer:{Available:"claim",Claimed:"pickup","Picked up":"drive","In transit":"deliver"},
 Receiver:{Pending:"cancel",Delivered:"confirm"},Donor:{Available:"cancel"},Admin:{Pending:"approve",Approved:"complete"}
};
const labels:Record<string,string>={claim:"Match & claim",pickup:"Confirm pickup",drive:"Start delivery",deliver:"Mark delivered",confirm:"Confirm receipt",cancel:"Cancel",approve:"Approve",complete:"Complete"};
type Row={id:string,title:string,kind:string,count:number,area:string,start:string,end:string,state:string,contact?:string,destination?:string,photo?:string};

function Board(){
 const [role,setRole]=useState("");
 const [rows,setRows]=useState<Row[]>([]);
 const [error,setError]=useState("");
 const [busy,setBusy]=useState(false);
 const [mode,setMode]=useState("");
 const [loaded,setLoaded]=useState(false);
 async function run(body?:Record<string,unknown>){
 setBusy(true);setError("");
 try{
 const response=await apiFetch("/api/khidmat",body?{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)}:{});
 const result=await response.json();
 if(!response.ok)throw Error(result.error);
 if(result.ok){await run();return}
 setRole(result.role);setRows(result.rows);setMode("");setLoaded(true);
 }catch(e){setError(e instanceof Error?e.message:"Please retry.")}
 finally{setBusy(false)}
 }
 useEffect(()=>{void run()},[]);
 async function submit(form:HTMLFormElement){
 const data=new FormData(form);
 const file=data.get("photo");
 data.delete("photo");
 if(file instanceof File&&file.size){
 if(file.size>2000000){setError("Choose an image under 2 MB.");return}
 const reader=new FileReader();
 reader.onload=()=>void run({...Object.fromEntries(data),photo:reader.result,kind:mode,action:"create"});
 reader.readAsDataURL(file);
 }else await run({...Object.fromEntries(data),kind:mode,action:"create"});
 }
 return <main className="kh board">
 {error&&<p role="alert">{error}</p>}
 {!loaded?<button onClick={()=>run()}>{busy?"Loading…":"Retry"}</button>:!role?<><h1>How will you use Khidmat?</h1>
 <p>Choose your account role. This selection is permanent.</p>
 {["Donor","Volunteer","Receiver"].map((r,i)=><button className="choice" disabled={busy} key={r} onClick={()=>run({action:"role",role:r})}>{r} · {["Share food","Collect and deliver meals","Request private assistance"][i]}</button>)}</>:<>
 <section><h1>{role} dashboard</h1><button onClick={()=>run()} disabled={busy}>Refresh</button></section>
 <p>{rows.length} records · {rows.filter(r=>r.state==="Confirmed"&&r.kind==="Donation").reduce((n,r)=>n+r.count,0)} servings confirmed</p>
 {role==="Volunteer"&&<p>Claim a pickup to match the oldest compatible request in the same area. Check dietary needs before pickup.</p>}
 {(role==="Donor"?["Donation"]:role==="Receiver"?["Food","Medical"]:[]).map(m=><button key={m} className="primary" onClick={()=>setMode(m)}>{m==="Donation"?"Donate food":"Request "+m.toLowerCase()}</button>)}
 {mode&&<form className="panel" onSubmit={e=>{e.preventDefault();void submit(e.currentTarget)}}>
 <section><h2>{mode} details</h2><button type="button" onClick={()=>setMode("")}>Close</button></section>
 <label>{mode==="Donation"?"Food, packaging and allergens":"Private request details"}<input name="title" required maxLength={300}/></label>
 {mode==="Donation"&&<><label>Food photo<input name="photo" type="file" accept="image/png,image/jpeg,image/webp"/></label>
 <label>Pickup from<input type="datetime-local" name="start" required/></label></>}
 {mode!=="Medical"?<label>Servings<input name="count" type="number" min="1" max="10000" required/></label>:<input type="hidden" name="count" value="1"/>}
 <label>Needed or available until<input type="datetime-local" name="end" required/></label>
 <label>Karachi area<select name="area">{["Gulshan-e-Iqbal","DHA","Clifton","Saddar","Malir","Korangi","North Nazimabad","Gulistan-e-Johar","Nazimabad","Landhi","North Karachi","PECHS","Bahadurabad","Scheme 33","Orangi Town"].map(area=><option key={area}>{area}</option>)}</select></label>
 <label>Private address<input name="address" required/></label>
 <label>Contact number<input type="tel" name="phone" required/></label>
 <button disabled={busy} className="primary">Submit {mode.toLowerCase()}</button></form>}
 <div className="records">{rows.map(r=>{
 const action=role==="Admin"&&r.kind!=="Medical"?null:actions[role]?.[r.state];
 return <article key={r.id}>
 {r.photo&&<img src={r.photo} alt="Donated food"/>}
 <section><b>{r.kind}</b><span>{r.state}</span></section>
 <h2>{r.title}</h2><p>{r.area} {r.kind!=="Medical"&&" · "+r.count+" servings"}</p>
 {r.kind==="Donation"&&<p>Pickup from {new Date(r.start).toLocaleString()}</p>}
 <p>Until {new Date(r.end).toLocaleString()}</p>
 {r.contact&&<p>{r.contact}</p>}{r.destination&&<p>Deliver to {r.destination}</p>}
 {action&&<button disabled={busy} className="primary" onClick={()=>run({action,id:r.id})}>{labels[action]}</button>}
 {role==="Admin"&&r.kind==="Medical"&&r.state==="Pending"&&<button onClick={()=>run({action:"reject",id:r.id})}>Reject</button>}
 </article>})}</div>
 {!rows.length&&<p>No activity yet.</p>}
 </>}
 </main>
}

export default function Home(){
 const [login,setLogin]=useState(false);
 useEffect(()=>setLogin(location.search.includes("login=1")),[]);
 if(login)return <Account><Board/></Account>;
 return <div className="kh">
 <header><div className="bar"><strong><HandHeart size={34}/>Khidmat</strong><nav><a href="#services">Services</a><a href="#how">How it works</a><a href="#faq">FAQs</a></nav><a className="cta" href="/?login=1">Sign in <ArrowUpRight size={18}/></a></div></header>
 <main>
 <div className="hero"><div><b><MapPin size={16}/> Karachi, Pakistan</b>
 <h1>Share a meal.<br/><em>Change a life.</em></h1>
 <p>Share extra food with families across Karachi. Our volunteers collect meals and deliver them to your neighbourhood.</p>
 <div className="buttons"><a className="cta" href="/?login=1">Donate food <ArrowRight size={18}/></a><a href="/?login=1">Request help</a></div></div>
 <img src="/meal.jpg" alt="A freshly prepared rice dish"/></div>
 <h2 id="services">How can we help you today?</h2>
 <div className="services">{services.map((name,i)=>{const Icon=icons[i];return <a key={name} href={i===6?"#match":i===7?"#impact":"/?login=1"}><Icon/>{name}</a>})}</div>
 <div className="story" id="how"><h2>How it works</h2><p>Share a meal and its pickup window. Families request help privately. A volunteer claims the pickup, delivers the meal and the family confirms receipt.</p>
 <h2 id="match">Smart matching</h2><p>We look for the earliest waiting family in the same area whose serving needs and timing fit the donation.</p>
 <h2 id="impact">Community impact</h2><p>Check your dashboard for confirmed servings and delivery progress.</p>
 <h2 id="faq">FAQs</h2><details><summary>Who sees my address?</summary>Only your assigned volunteer during delivery and authorized administrators can access your private address.</details>
 <details><summary>How do I request medical help?</summary>Choose Receiver and submit a private medical request for admin review.</details></div>
 </main><footer>Khidmat · Karachi, Pakistan</footer></div>
}
