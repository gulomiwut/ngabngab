import { randomBytes, randomUUID, scryptSync, timingSafeEqual, createHash } from "node:crypto";
const hash=x=>createHash("sha256").update(x).digest("hex");
const passwordHash=p=>{const salt=randomBytes(16).toString("hex");return salt+":"+scryptSync(p,salt,64).toString("hex")};
const verify=(p,h)=>{if(typeof h!=="string"||!h.includes(":"))return false;const [salt,encoded]=h.split(":");const a=scryptSync(p,salt,64),b=Buffer.from(encoded,"hex");return a.length===b.length&&timingSafeEqual(a,b)};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const slugRE=/^[a-z0-9][a-z0-9-]{2,39}$/;
const txt=(v,max)=>typeof v==="string"?v.trim().slice(0,max):"";
const token=v=>typeof v==="string"&&uuid.test(v)?v:null;
const allowed=["Cuci Kendaraan","Bengkel","Barbershop & Salon","Laundry","Klinik","Layanan Administrasi","Servis Elektronik","Lainnya"];
const serviceDefaults={"Cuci Kendaraan":"Cuci reguler",Bengkel:"Servis kendaraan","Barbershop & Salon":"Potong rambut",Laundry:"Laundry reguler",Klinik:"Konsultasi","Layanan Administrasi":"Layanan reguler","Servis Elektronik":"Pemeriksaan perangkat","Lainnya":"Layanan reguler"};
const id=v=>Number.isSafeInteger(Number(v))&&Number(v)>0?Number(v):null;
const int=(v,min,max)=>v!==null&&v!==undefined&&v!==""&&Number.isInteger(Number(v))&&Number(v)>=min&&Number(v)<=max?Number(v):null;
const authActions=new Set(["owner","call","start","finish","skip","service_save","service_toggle","settings","logout","approve","reject","update_eta","redeem"]);
const adminActions=new Set(["admin_login","admin_list","admin_activate","admin_suspend","admin_code","admin_logout"]);
const publicActions=new Set(["directory","status","register","login","book","cancel","rating"]);
function configured(){return !!process.env.SUPABASE_URL&&!!process.env.SUPABASE_SERVICE_ROLE_KEY}
async function rpc(action,p){
 const url=process.env.SUPABASE_URL?.replace(/\/+$/,""),key=process.env.SUPABASE_SERVICE_ROLE_KEY;
 if(!url||!key)throw Error("Database belum dikonfigurasi.");
 const headers={apikey:key,"Content-Type":"application/json"};
 if(key.startsWith("eyJ"))headers.Authorization="Bearer "+key;
 const res=await fetch(url+"/rest/v1/rpc/qwikar_rpc",{method:"POST",headers,body:JSON.stringify({p_action:action,p}),cache:"no-store",signal:AbortSignal.timeout(15000)});
 if(!res.ok){console.error("QWIKAR database response",res.status,action);throw Error("Database request failed.");}
 return res.json();
}
function settings(x){
 const name=txt(x.name,80),category=txt(x.category,40),address=txt(x.address,160),timezone=txt(x.timezone,32),capacity=int(x.capacity,1,10);
 if(name.length<2||!allowed.includes(category)||!["Asia/Jakarta","Asia/Makassar","Asia/Jayapura"].includes(timezone)||capacity===null)return null;
 return {name,category,address,timezone,capacity,is_open:!!x.is_open,lead_minutes:int(x.lead_minutes??10,0,120)??10};
}
export default async function handler(req,res){
 const send=(status,data)=>{res.setHeader("Cache-Control","no-store, private");return res.status(status).json(data)};
 if(req.method==="GET")return send(configured()?200:503,{configured:configured(),app:"QWIKAR"});
 if(req.method!=="POST")return send(405,{error:"Metode tidak didukung."});
 if(!configured())return send(503,{error:"Database belum terhubung. Atur environment variables Vercel."});
 try{
 const origin=req.headers.origin,host=req.headers["x-forwarded-host"]||req.headers.host;
 if(origin){let u;try{u=new URL(origin)}catch{return send(403,{error:"Origin tidak valid."})}if(!host||u.host!==host)return send(403,{error:"Origin tidak valid."})}
 if(Number(req.headers["content-length"]||0)>8192)return send(413,{error:"Data terlalu besar."});
 let x=req.body;
 if(typeof x==="string"){try{x=JSON.parse(x)}catch{return send(400,{error:"Format tidak valid."})}}
 if(!x||typeof x!=="object"||Array.isArray(x)||JSON.stringify(x).length>8192)return send(400,{error:"Format tidak valid."});
 const action=x.action;
 if(!publicActions.has(action)&&!authActions.has(action)&&!adminActions.has(action))return send(400,{error:"Tindakan tidak dikenal."});
 const slug=txt(x.slug,40);
 if(!authActions.has(action)&&!adminActions.has(action)&&action!=="directory"&&!slugRE.test(slug))return send(400,{error:"ID usaha tidak valid."});
 const session=typeof req.headers.authorization==="string"?req.headers.authorization.replace(/^Bearer /,""):"";
 if((authActions.has(action)||adminActions.has(action)&&action!=="admin_login")&&!/^[a-f0-9]{64}$/.test(session))return send(401,{error:"Silakan masuk sebagai pengelola usaha."});
 if(["login","admin_login","register","book","redeem"].includes(action)){
  const ip=String(req.headers["x-forwarded-for"]||req.socket?.remoteAddress||"unknown").split(",")[0].trim();
  const limit=["login","admin_login","redeem"].includes(action)?10:action==="register"?5:15;
  const gate=await rpc("rate",{key:hash(ip+":"+action),limit});
  if(!gate.ok)return send(429,{error:"Terlalu banyak permintaan. Coba kembali sebentar lagi."});
 }
 let p={slug,token:token(x.token),session_hash:session?hash(session):null};
 let result;
 if(action==="admin_login"){
  const adminUser=process.env.QWIKAR_ADMIN_USERNAME,adminPass=process.env.QWIKAR_ADMIN_PASSWORD;
  if(!adminUser||!adminPass||adminPass.length<16)return send(503,{error:"Set QWIKAR_ADMIN_USERNAME dan QWIKAR_ADMIN_PASSWORD (minimal 16 karakter) di Vercel."});
  const username=typeof x.username==="string"?x.username:"",password=typeof x.password==="string"?x.password:"";
  if(username.length>128||password.length>256||!timingSafeEqual(Buffer.from(hash(username)),Buffer.from(hash(adminUser)))||!timingSafeEqual(Buffer.from(hash(password)),Buffer.from(hash(adminPass))))return send(401,{error:"Akun Authenticator tidak valid."});
  const session=randomBytes(32).toString("hex");
  result=await rpc("admin_login_session",{session_hash:hash(session)});
  if(result.error)return send(result.code||400,{error:result.error});
  return send(200,{session});
 }
 if(adminActions.has(action)){
  if(["admin_activate","admin_suspend","admin_code"].includes(action)){
   p.business_id=id(x.business_id);if(!p.business_id)return send(400,{error:"Usaha tidak valid."});
  }
  if(["admin_activate","admin_code"].includes(action)){p.days=int(x.days,1,3650);if(p.days===null)return send(400,{error:"Durasi lisensi 1–3650 hari."});}
  let code;
  if(action==="admin_code"){code="QW-"+randomBytes(12).toString("hex").toUpperCase();p.code_hash=hash(code);}
  result=await rpc(action,p);
  if(result.error)return send(result.code||400,{error:result.error});
  return send(200,code?{...result,code}:result);
 }
 if(action==="redeem"){
  const code=txt(x.code,40).toUpperCase();if(!/^QW-[A-F0-9]{24}$/.test(code))return send(400,{error:"Format kode lisensi tidak valid."});
  p.code_hash=hash(code);
 }
 if(["approve","reject","update_eta"].includes(action)){
  p.id=id(x.id);if(!p.id)return send(400,{error:"Permintaan tidak valid."});
  p.customer_note=txt(x.customer_note,300);
  if(action!=="reject"){
   p.wait_minutes=int(x.wait_minutes,0,1440);p.duration=int(x.duration,5,480);p.lead_minutes=int(x.lead_minutes,0,120);
   if([p.wait_minutes,p.duration,p.lead_minutes].includes(null))return send(400,{error:"Durasi tunggu, layanan, atau waktu kedatangan tidak valid."});
  }
 }
 if(action==="register"||action==="login"){
   const password=typeof x.password==="string"?x.password:"";
   if(password.length< (action==="register"?12:1)||password.length>128)return send(400,{error:action==="register"?"Kata sandi minimal 12 karakter.":"Kata sandi tidak valid."});
   const session=randomBytes(32).toString("hex");
   if(action==="register"){
    const profile=settings({...x,is_open:true});
    if(!profile)return send(400,{error:"Lengkapi profil usaha dengan benar."});
    result=await rpc("register",{...p,...profile,password_hash:passwordHash(password),session_hash:hash(session),service_name:serviceDefaults[profile.category]||"Layanan reguler"});
   }else{
    const lookup=await rpc("auth_lookup",{slug});
    if(lookup.error || !verify(password,lookup.password_hash))return send(401,{error:"ID usaha atau kata sandi salah."});
    result=await rpc("login_session",{business_id:lookup.id,session_hash:hash(session)});
   }
   if(result.error)return send(result.code||400,{error:result.error});
   return send(200,{...result,session});
 }
 if(action==="book"){
   const name=txt(x.name,60),reference=txt(x.reference,50),service_id=id(x.service_id);
   if(!name||!service_id)return send(400,{error:"Lengkapi nama dan layanan."});
   const key=randomUUID();p={...p,token:key,previous_token:token(x.token),name,reference,service_id};
 } 
 if(action==="cancel"||action==="rating"){
   if(!p.token)return send(400,{error:"Tiket tidak valid."});
   if(action==="rating"){const rating=int(x.rating,1,5);if(rating===null)return send(400,{error:"Penilaian tidak valid."});p.rating=rating}
 }
 if(["start","finish","skip","service_toggle"].includes(action)){p.id=id(x.id);if(!p.id)return send(400,{error:"Nomor tidak valid."})}
 if(action==="service_save"){
   const name=txt(x.name,60),duration=int(x.duration,5,480),price=int(x.price,0,100000000);
   if(name.length<2||duration===null||price===null||(x.id!=null&&!id(x.id)))return send(400,{error:"Lengkapi nama, durasi, dan harga."});
   p={...p,id:x.id==null?null:id(x.id),name,duration,price};
 }
 if(action==="settings"){const profile=settings(x);if(!profile)return send(400,{error:"Pengaturan usaha tidak valid."});p={...p,...profile}}
 result=await rpc(action,p);
 if(result.error)return send(result.code||400,{error:result.error});
 return send(200,action==="book"?{...result,token:p.token}:result);
 }catch(e){console.error("QWIKAR request error:",e.message);return send(503,{error:"Layanan belum dapat diakses. Coba lagi atau periksa setup database."})}
}
