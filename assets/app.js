"use strict";
const $=id=>document.getElementById(id);
const params=new URLSearchParams(location.search),demo=location.protocol==="file:"||params.get("demo")==="1";
const portal=demo&&["merchant","admin","customer"].includes(params.get("portal"))?params.get("portal"):document.body.dataset.portal;
const categories=["Cuci Kendaraan","Bengkel","Barbershop & Salon","Laundry","Klinik","Layanan Administrasi","Servis Elektronik","Lainnya"];
const statuses={pending:"Menunggu ACC",waiting:"Disetujui",called:"Dipanggil",serving:"Sedang dilayani",done:"Selesai",cancelled:"Dibatalkan",rejected:"Ditolak"};
const licenses={pending:"Menunggu aktivasi",active:"Aktif",suspended:"Ditangguhkan",expired:"Kedaluwarsa"};
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
const num=n=>Number(n||0).toLocaleString("id-ID"),money=n=>Number(n)===0?"Hubungi usaha":"Rp"+num(n),no=n=>n==null?"—":"Q-"+String(n).padStart(3,"0");
const time=(t,z="Asia/Jayapura")=>new Date(Number(t)).toLocaleTimeString("id-ID",{hour:"2-digit",minute:"2-digit",timeZone:z});
const date=(t,z="Asia/Jayapura")=>t?new Date(Number(t)).toLocaleString("id-ID",{day:"numeric",month:"short",year:"numeric",hour:"2-digit",minute:"2-digit",timeZone:z}):"—";
const day=()=>new Date().toLocaleDateString("id-ID",{weekday:"long",day:"numeric",month:"long",year:"numeric"});
const random=()=>crypto.randomUUID?crypto.randomUUID():Array.from({length:36},()=>Math.floor(Math.random()*16).toString(16)).join("");
const read=(k,f)=>{try{return JSON.parse(localStorage.getItem(k)||"null")??f}catch{return f}};
const save=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch{}};
const sskey="qwikar-v2-"+(demo?"demo-":"")+(portal==="admin"?"admin":"merchant");
const getSession=()=>{try{return sessionStorage.getItem(sskey)||""}catch{return ""}};
const setSession=v=>{try{if(v)sessionStorage.setItem(sskey,v);else sessionStorage.removeItem(sskey)}catch{}};
const ticketkey="qwikar-v2-"+(demo?"demo-":"")+"tickets";
const hash=new URLSearchParams(location.hash.slice(1));
let slug=params.get("usaha")||hash.get("b")||"",saved=read(ticketkey,{}),session=portal==="customer"?"":getSession(),data=null,ownerSlug="",view="queue",authView="login",editService=null,notice="",error="",busy=false,connected=false,lastNotification="",filter="",issuedCode="",modalType="",modalItem=null,refreshing=false;
if(slug&&hash.get("t")){saved[slug]=hash.get("t");save(ticketkey,saved)}
const sessionExpired=()=>{session="";setSession("");data=null};
function link(kind,s="",ticket=false){
 let file=kind==="merchant"?"index.html":kind==="admin"?"authenticator.html":"customer.html";
 if(location.protocol==="file:")file=decodeURIComponent(location.pathname.split("/").pop()||"index.html");
 const u=new URL(file,location.href);u.search="";u.hash="";
 if(demo)u.searchParams.set("demo","1");
 if(location.protocol==="file:")u.searchParams.set("portal",kind);
 if(s)u.searchParams.set("usaha",s);
 if(ticket&&saved[s])u.hash=new URLSearchParams({b:s,t:saved[s]}).toString();
 return u.href
}
function baseDemo(){const now=Date.now();return{businesses:[
 {id:1,slug:"demo-auto",name:"Qwik Auto Care",category:"Cuci Kendaraan",address:"Usaha contoh · Ambon",timezone:"Asia/Jayapura",capacity:2,is_open:true,license_status:"active",license_until:now+30*86400000,lead_minutes:10,next_number:1,created:now,services:[{id:1,name:"Cuci reguler",duration:25,price:45000,enabled:true},{id:2,name:"Cuci lengkap",duration:40,price:65000,enabled:true}]},
 {id:2,slug:"demo-studio",name:"Studio Potong",category:"Barbershop & Salon",address:"Usaha contoh · Ambon",timezone:"Asia/Jayapura",capacity:1,is_open:true,license_status:"pending",license_until:null,lead_minutes:10,next_number:1,created:now,services:[{id:3,name:"Potong rambut",duration:30,price:35000,enabled:true}]}],tickets:[],codes:[],logs:[],nextTicket:1,nextBusiness:3,nextService:4}}
function dbDemo(){let d=read("qwikar-v2-demo-data",null);if(!d){d=baseDemo();save("qwikar-v2-demo-data",d)}return d}
function licState(b){return b.license_status==="active"&&Number(b.license_until)<=Date.now()?"expired":b.license_status}
function demoSnapshot(d,b,tk,admin){
 const q=d.tickets.filter(t=>t.business_id===b.id),l=licState(b),valid=l==="active",rows=q.filter(t=>new Date(t.created).toDateString()===new Date().toDateString()||["pending","waiting","called","serving"].includes(t.status));
 const clean=t=>{if(!t)return null;const{token,...r}=t;return r},own=clean(q.find(t=>t.token===tk)),active=q.filter(t=>["waiting","called","serving"].includes(t.status)).map(({token,name,reference,customer_note,...r})=>r);
 const done=rows.filter(t=>t.status==="done"),ratings=done.filter(t=>t.rating),starts=rows.filter(t=>t.started),avg=(a,f)=>a.length?a.reduce((n,t)=>n+f(t),0)/a.length:null;
 const {services,next_number,license_until,license_status,...business}=b;
 Object.assign(business,{is_open:b.is_open&&valid,operational_open:b.is_open},admin?{license_status:l,license_until,license_valid:valid}:{});
 return {business,services:services.filter(s=>admin||s.enabled),active,own,pending_count:q.filter(t=>t.status==="pending").length,rows:admin?rows.map(clean):[],stats:{completed:done.length,cancelled:rows.filter(t=>["cancelled","rejected"].includes(t.status)).length,reviews:ratings.length,rating:avg(ratings,t=>t.rating),avg_wait:avg(starts,t=>(t.started-t.created)/60000),avg_service:avg(done,t=>(t.finished-t.started)/60000)}};
}
async function mock(action,p){
 const d=dbDemo(),now=Date.now(),fail=m=>{throw Error(m)},adminList=()=>({businesses:d.businesses.map(({services,next_number,...b})=>({...b,license_status:licState(b)})),logs:d.logs.slice().reverse()});
 const write=()=>save("qwikar-v2-demo-data",d);
 if(action==="admin_login")return{session:"demo-admin"};
 if(action==="admin_logout"||action==="logout")return{ok:true};
 if(action.startsWith("admin_")){
  if(action==="admin_list")return adminList();
  const b=d.businesses.find(x=>x.id===Number(p.business_id));if(!b)fail("Usaha tidak ditemukan.");
  let code;
  if(action==="admin_activate"){b.license_until=(licState(b)==="active"?Math.max(now,b.license_until):now)+Number(p.days)*86400000;b.license_status="active"}
  if(action==="admin_suspend"){b.license_status="suspended";d.codes.filter(x=>x.business_id===b.id&&!x.used).forEach(c=>c.used=true)}
  if(action==="admin_code"){code="QW-"+random().replace(/-/g,"").slice(0,24).toUpperCase();d.codes.push({code,business_id:b.id,days:Number(p.days),expires:now+604800000,used:false})}
  d.logs.push({name:b.name,action:action.replace("admin_",""),created:now,license_until:b.license_until});write();return {...adminList(),...(code?{code}:{})}
 }
 if(action==="demo_businesses")return{businesses:d.businesses};
 if(action==="register"){
  if(d.businesses.some(x=>x.slug===p.slug))fail("ID usaha sudah digunakan.");
  const b={id:d.nextBusiness++,slug:p.slug,name:p.name,category:p.category,address:p.address,timezone:p.timezone,capacity:Number(p.capacity),is_open:true,license_status:"pending",license_until:null,lead_minutes:10,next_number:1,created:now,services:[{id:d.nextService++,name:"Layanan reguler",duration:30,price:0,enabled:true}]};
  d.businesses.push(b);write();return{slug:b.slug,session:"demo:"+b.slug}
 }
 if(action==="login"){const b=d.businesses.find(b=>b.slug===p.slug);if(!b)fail("Usaha tidak ditemukan.");return {slug:b.slug,session:"demo:"+b.slug}}
 const admin=["owner","call","start","finish","skip","approve","reject","update_eta","service_save","service_toggle","settings","redeem"].includes(action);
 const b=d.businesses.find(b=>b.slug===(admin?(session.split(":")[1]||ownerSlug):p.slug));
 if(!b)fail("Usaha tidak ditemukan.");
 const q=d.tickets.filter(t=>t.business_id===b.id),t=q.find(t=>t.id===Number(p.id)),own=q.find(t=>t.token===p.token);
 const valid=licState(b)==="active";
 if(["book","approve","update_eta","settings","service_save","service_toggle"].includes(action)&&!valid)fail("Lisensi usaha belum aktif.");
 let newToken;
 if(action==="redeem"){let c=d.codes.find(c=>c.code===String(p.code).trim().toUpperCase()&&c.business_id===b.id&&!c.used&&c.expires>now);if(!c)fail("Kode tidak valid.");c.used=true;b.license_until=(valid?Math.max(now,b.license_until):now)+c.days*86400000;b.license_status="active";d.logs.push({name:b.name,action:"redeem",created:now,license_until:b.license_until})}
 else if(action==="book"){
  if(!b.is_open)fail("Usaha tidak menerima antrean.");
  const svc=b.services.find(s=>s.id===Number(p.service_id)&&s.enabled);if(!svc)fail("Layanan tidak tersedia.");
  if(q.some(t=>["pending","waiting","called","serving"].includes(t.status)&&(t.token===p.token||p.reference&&String(t.reference).toLowerCase()===p.reference.toLowerCase())))fail("Permintaan sudah aktif.");
  newToken=random();d.tickets.push({id:d.nextTicket++,business_id:b.id,number:null,token:newToken,name:p.name,reference:p.reference||"",service_id:svc.id,service_name:svc.name,duration:svc.duration,price:svc.price,status:"pending",created:now,lead_minutes:b.lead_minutes,customer_note:""});
 }
 else if(action==="approve"||action==="update_eta"){
  if(!t||t.status!==(action==="approve"?"pending":"waiting"))fail("Permintaan sudah berubah.");
  if(action==="approve"){t.number=b.next_number++;t.status="waiting";t.approved=now}
  t.eta_at=now+Number(p.wait_minutes)*60000;t.duration=Number(p.duration);t.lead_minutes=Number(p.lead_minutes);t.customer_note=p.customer_note||"";
 }
 else if(action==="reject"){if(!t||t.status!=="pending")fail("Permintaan sudah berubah.");t.status="rejected";t.customer_note=p.customer_note||"";t.finished=now}
 else if(action==="call"){if(q.filter(t=>["called","serving"].includes(t.status)).length>=b.capacity)fail("Semua loket terisi.");const w=q.filter(t=>t.status==="waiting").sort((a,b)=>a.number-b.number)[0];if(!w)fail("Belum ada antrean disetujui.");w.status="called";w.called=now}
 else if(action==="start"){if(!t||t.status!=="called")fail("Status berubah.");t.status="serving";t.started=now}
 else if(action==="finish"){if(!t||t.status!=="serving")fail("Status berubah.");t.status="done";t.finished=now}
 else if(action==="skip"){if(!t||t.status!=="called")fail("Status berubah.");t.status="cancelled";t.finished=now}
 else if(action==="cancel"){if(!own||!["pending","waiting","called"].includes(own.status))fail("Tidak dapat dibatalkan.");own.status="cancelled";own.finished=now}
 else if(action==="rating"){if(!own||own.status!=="done"||own.rating)fail("Tidak dapat dinilai.");own.rating=Number(p.rating)}
 else if(action==="service_save"){const s=b.services.find(s=>s.id===Number(p.id));if(s)Object.assign(s,{name:p.name,duration:Number(p.duration),price:Number(p.price)});else b.services.push({id:d.nextService++,name:p.name,duration:Number(p.duration),price:Number(p.price),enabled:true})}
 else if(action==="service_toggle"){const s=b.services.find(s=>s.id===Number(p.id));if(!s)fail("Layanan tidak ditemukan.");s.enabled=!s.enabled}
 else if(action==="settings"){if(q.filter(t=>["called","serving"].includes(t.status)).length>Number(p.capacity))fail("Kapasitas kurang dari jumlah aktif.");Object.assign(b,{...p,capacity:Number(p.capacity),lead_minutes:Number(p.lead_minutes)})}
 if(!["owner","status"].includes(action))write();
 return {...demoSnapshot(d,b,newToken||p.token,admin),...(newToken?{token:newToken}:{})}
}
async function api(action,p={}){
 if(demo)return mock(action,p);
 const r=await fetch("/api/qwikar",{method:"POST",headers:{"Content-Type":"application/json",...(session?{Authorization:"Bearer "+session}:{})},body:JSON.stringify({action,...p}),cache:"no-store"});
 const v=await r.json();if(!r.ok){if(r.status===401&&action!=="login"&&action!=="admin_login"&&portal!=="customer")sessionExpired();throw Error(v.error||"Terjadi kendala pada server.");}return v
}
function eta(d){
 const running=d.active.filter(t=>["called","serving"].includes(t.status)),waiting=d.active.filter(t=>t.status==="waiting").sort((a,b)=>a.number-b.number),loads=Array(Math.max(1,d.business.capacity)).fill(0);
 running.forEach((t,i)=>loads[i%loads.length]+=t.status==="serving"?Math.max(0,t.duration-Math.floor((Date.now()-t.started)/60000)):t.duration);
 const plan=waiting.map((t,i)=>{let slot=loads.indexOf(Math.min(...loads)),estimate=loads[slot];loads[slot]+=t.duration;return {...t,estimate,ahead:running.length+i}});
 return {running,waiting:plan,newWait:Math.min(...loads)}
}
function minLeft(t){return t?.eta_at?Math.max(0,Math.ceil((Number(t.eta_at)-Date.now())/60000)):null}
function pill(s,lic=false){return '<span class="pill '+esc(s)+'">'+esc((lic?licenses:statuses)[s]||s)+'</span>'}
function btn(text,act,cls="primary",attrs=""){return '<button type="button" class="btn '+cls+'" data-act="'+esc(act)+'" '+attrs+'>'+esc(text)+'</button>'}
function aBtn(text,url,cls="outline",extra=""){return '<a class="btn '+cls+'" href="'+esc(url)+'" '+extra+'>'+esc(text)+'</a>'}
function field(label,name,type,value,attrs=""){return '<label class="field">'+esc(label)+'<input name="'+esc(name)+'" type="'+esc(type)+'" value="'+esc(value??"")+'" '+attrs+'></label>'}
function options(list,current){return list.map(x=>'<option '+(x===current?"selected":"")+'>'+esc(x)+'</option>').join("")}
function head(title,desc,actions=""){return '<div class="page-head"><div><h1>'+esc(title)+'</h1><p>'+esc(desc)+'</p></div>'+actions+'</div>'}
function empty(s){return '<div class="empty">'+esc(s)+'</div>'}
function kpi(label,value,note,icon){return '<div class="kpi"><div class="kpi-top">'+esc(label)+'<span class="kpi-icon">'+esc(icon)+'</span></div><strong>'+esc(value)+'</strong><small>'+esc(note)+'</small></div>'}
function alerts(){
 return (demo?'<div class="banner warning"><span><b>Mode demo lokal.</b> Data hanya pada browser ini; QR demo tidak dapat diakses perangkat lain.</span>'+(!location.protocol.startsWith("file")?aBtn("Mode online",location.pathname,"outline small"):"")+'</div>':!connected?'<div class="banner warning"><span>Server atau database belum terhubung.</span>'+aBtn("Coba demo",location.pathname+"?demo=1","outline small")+'</div>':'')+
 (error?'<div class="banner error"><span>'+esc(error)+'</span><button data-act="dismiss" aria-label="Tutup">×</button></div>':'')+(notice?'<div class="banner"><span>'+esc(notice)+'</span><button data-act="dismiss" aria-label="Tutup">×</button></div>':'')
}
function customerHeader(){return '<header class="customer-top"><div class="header-brand"><span class="mark">Q</span><div>QWIKAR<br><small style="letter-spacing:0;font-weight:600">SMART INTEGRATED SYSTEMS</small></div></div><span class="portal-label" style="color:#6a8b7a">Pelanggan</span></header>'}
function adminHeader(){return '<header class="customer-top"><div class="header-brand"><span class="mark">Q</span><div>QWIKAR<br><small style="letter-spacing:0;font-weight:600">AUTHENTICATOR</small></div></div><div class="header-links">'+aBtn("Portal usaha",link("merchant"),"outline small")+(session?btn("Keluar","logout","danger small"):"")+'</div></header>'}
function footer(){return '<footer class="footer">QWIKAR — Smart Integrated Systems · Estimasi bukan janji waktu pasti.</footer>'}
function shell(page){
 if(portal==="customer")return customerHeader()+'<main class="customer-shell">'+alerts()+page+footer()+'</main>';
 if(portal==="admin")return adminHeader()+'<main class="auth-admin">'+alerts()+page+footer()+'</main>';
 if(!session||!data)return '<header class="customer-top"><div class="header-brand"><span class="mark">Q</span><div>QWIKAR<br><small style="letter-spacing:0;font-weight:600">SMART INTEGRATED SYSTEMS</small></div></div>'+aBtn("Authenticator",link("admin"),"outline small")+'</header><main class="auth-admin">'+alerts()+page+footer()+'</main>';
 const b=data.business,items=[["queue","▥","Dashboard antrean"],["qr","▦","QR & link pelanggan"],["services","▧","Layanan"],["quality","◈","Kualitas pelayanan"],["settings","⚙","Pengaturan"],["license","◇","Lisensi usaha"]];
 return '<div class="overlay" id="overlay" data-act="menu"></div><aside class="sidebar" id="sidebar"><button class="brand" data-go="queue"><span class="mark">Q</span><span><b>QWIKAR</b><small>SMART INTEGRATED<br>SYSTEMS</small></span></button><div class="workspace"><div class="avatar">'+esc(b.name[0])+'</div><div><b>'+esc(b.name)+'</b><small>Ruang kerja usaha</small></div></div><div class="nav-label">OPERASIONAL</div><nav class="nav">'+items.map(([v,i,t])=>'<button data-go="'+v+'" class="'+(view===v?"active":"")+'"><span class="nav-symbol">'+i+'</span> '+t+'</button>').join("")+'</nav><div class="sidebar-bottom"><div class="system-state"><span class="dot '+(demo?"demo":connected?"live":"")+'"></span><div><b>'+esc(demo?"Demo lokal":connected?"Server online":"Koneksi terputus")+'</b><small>Lisensi '+esc(licenses[b.license_status]||"")+'</small></div></div><a class="portal-switch" href="'+esc(link("admin"))+'">Portal Authenticator</a><div class="version"><span>QWIKAR</span><span>v2.0</span></div></div></aside><div class="main"><header class="topbar"><div class="bread"><button class="mobile-menu" data-act="menu" aria-label="Buka menu">☰</button><span>Workspace</span><span>/</span><strong>'+esc(items.find(x=>x[0]===view)?.[2]||"Dashboard")+'</strong></div><div class="top-actions"><span class="top-date">'+day()+'</span>'+pill(b.license_status,true)+btn("Keluar","logout","outline small")+'</div></header><main class="content">'+alerts()+page+footer()+'</main></div>'
}
function merchantAuth(){
 const register=authView==="register";
 const demoBusinesses=demo?dbDemo().businesses:[];
 return '<div class="auth-wrap"><div class="auth-art"><span class="mark">Q</span><h2>Antrean lebih tertata.<br>Pelayanan lebih cepat.</h2><p>QWIKAR menghubungkan usaha jasa dan pelanggan melalui satu link atau QR khusus. Setiap usaha memiliki akun dan ruang kerja sendiri.</p><ul><li>Aktivasi melalui Authenticator</li><li>ACC permintaan serta estimasi kedatangan</li><li>Antrean dan kualitas pelayanan terintegrasi</li></ul></div><section class="panel auth-form"><h2>'+(register?"Daftar usaha jasa":"Masuk ke ruang kerja")+'</h2><p>'+(register?"Akun baru memerlukan aktivasi lisensi administrator.":"Masuk menggunakan ID usaha dan kata sandi.")+'</p><form id="'+(register?"register-form":"login-form")+'">'+(register?'<div class="form-grid">'+field("Nama usaha","name","text","","required minlength=2 maxlength=80")+field("ID usaha","slug","text","","required minlength=3 maxlength=40 pattern=\"[a-z0-9](?:[a-z0-9]|-){2,39}\"")+'<label class="field">Kategori<select name="category">'+options(categories,"Cuci Kendaraan")+'</select></label>'+field("Jumlah loket","capacity","number",1,"required min=1 max=10")+'<label class="field full">Alamat<input name="address" maxlength=160 placeholder="Alamat usaha"></label><label class="field full">Zona waktu<select name="timezone"><option value="Asia/Jayapura">WIT</option><option value="Asia/Makassar">WITA</option><option value="Asia/Jakarta">WIB</option></select></label></div>':demo?'<label class="field">Akun usaha demo<select name="slug">'+demoBusinesses.map(b=>'<option value="'+esc(b.slug)+'">'+esc(b.name)+'</option>').join("")+'</select></label>':field("ID usaha","slug","text","","required maxlength=40 autocomplete=username"))+(demo?'<p class="notice-text">Simulasi: tidak menggunakan kata sandi sungguhan.</p>':field("Kata sandi","password","password","","required maxlength=128 "+(register?"minlength=12 autocomplete=new-password":"autocomplete=current-password")))+'<button class="btn primary wide" '+(!connected&&!demo?"disabled":"")+' type="submit">'+(register?"Daftarkan usaha":"Masuk")+'</button></form><p class="auth-switch">'+(register?'Sudah terdaftar? '+btn("Masuk","login-view","outline small"):'Belum punya usaha? '+btn("Buat akun usaha","register-view","outline small"))+'</p></section></div>'
}
function licensePage(){
 const b=data.business;
 return '<div class="license-lock">'+head("Lisensi usaha","Kelola status akses QWIKAR untuk "+b.name)+
 '<section class="license-banner '+esc(b.license_status)+'"><div><h2>'+esc(licenses[b.license_status]||"Lisensi")+'</h2><p>'+ (b.license_valid?"Berlaku sampai "+date(b.license_until,b.timezone):"Antrean baru hanya dapat diterima setelah lisensi aktif.")+'</p></div>'+pill(b.license_status,true)+'</section><section class="panel"><h2>Aktivasi dengan kode lisensi</h2><p>Masukkan kode yang diberikan admin Authenticator, atau hubungi admin untuk aktivasi langsung. Kode hanya berlaku sekali untuk usaha ini.</p><form id="redeem-form"><label class="field">Kode lisensi<input name="code" maxlength=40 placeholder="QW-..." required autocomplete=off></label><button type="submit" class="btn primary" style="margin-top:15px">Aktifkan lisensi</button></form><div style="margin-top:15px;display:flex;gap:10px;flex-wrap:wrap">'+btn("Cek status aktivasi","refresh","outline")+ (demo?aBtn("Buka Authenticator demo",link("admin"),"outline"):"")+'</div></section><section class="panel"><h3>ID usaha</h3><div class="linkbox">'+esc(b.slug)+'</div></section></div>'
}
function qrPage(){
 const b=data.business,u=link("customer",b.slug);
 return head("QR & link pelanggan","Bagikan QR atau tautan ini kepada pelanggan. Mereka masuk langsung ke formulir usaha Anda.")+'<section class="panel qr-panel"><div class="qr-frame" id="qr-image">'+empty("Membuat QR…")+'</div><div><h2>'+esc(b.name)+'</h2><p>'+esc(b.category)+' · '+esc(b.address||"Alamat belum dicantumkan")+'</p><div class="linkbox">'+esc(u)+'</div><div class="ticket-actions">'+btn("Salin link pelanggan","copy-link")+aBtn("Buka halaman pelanggan",u,"outline",'target="_blank" rel="noopener"')+btn("Unduh QR","download-qr","outline")+'</div><p class="notice-text">'+(demo?"QR demo hanya berlaku dalam lingkungan demo lokal.":"Pemindaian QR membuka halaman pelanggan tanpa login; bukan akses dashboard usaha.")+'</p></div></section>';
}
function dashboard(){
 const d=data,b=d.business,e=eta(d),pending=d.rows.filter(t=>t.status==="pending").sort((a,b)=>a.created-b.created),queue=d.rows.filter(t=>t.status!=="pending").sort((a,b)=>(a.number??1e10)-(b.number??1e10));
 return head("Dashboard antrean","ACC permintaan, berikan durasi tunggu, dan panggil pelanggan sesuai giliran.",b.license_valid?btn("QR & link pelanggan","qr","outline"):"")+
 (!b.license_valid?'<div class="banner warning"><span>Lisensi belum aktif. Antrean baru dan ACC dinonaktifkan; antrean yang sudah disetujui tetap dapat diselesaikan.</span>'+btn("Kelola lisensi","license","outline small")+'</div>':'')+
 '<div class="kpis">'+kpi("Menunggu ACC",pending.length+" permintaan","Belum punya nomor","▤")+kpi("Antrean disetujui",e.waiting.length+" orang","Menunggu dipanggil","◷")+kpi("Loket terisi",e.running.length+"/"+b.capacity,"Sedang dipanggil / dilayani","▥")+kpi("Selesai hari ini",d.stats.completed+" orang","Rating "+(d.stats.reviews?Number(d.stats.rating).toFixed(1)+"/5":"—"),"✓")+'</div><section class="panel" style="margin-bottom:18px"><div class="panel-title"><h2>Permintaan baru · Menunggu ACC</h2><span class="pill pending">'+pending.length+' permintaan</span></div>'+
 (pending.length?pending.map(t=>'<div class="pending-card"><div><h3>'+esc(t.name)+'</h3><p>'+esc(t.service_name)+' · '+date(t.created,b.timezone)+(t.reference?" · "+esc(t.reference):"")+'</p></div><div class="row-actions">'+btn("ACC & atur waktu","approve","primary small",'data-id="'+t.id+'" '+(!b.license_valid?"disabled":""))+btn("Tolak","reject","danger small",'data-id="'+t.id+'"')+'</div></div>').join(""):empty("Belum ada permintaan baru. Bagikan QR/link agar pelanggan dapat mengirim antrean."))+'</section>'+
 '<div class="call-bar"><div><span>Antrean berikutnya</span><b>'+esc(e.waiting.length?no(e.waiting[0].number):"Belum ada antrean disetujui")+'</b></div>'+btn("Panggil berikutnya","call","primary",(!e.waiting.length||e.running.length>=b.capacity?"disabled":""))+'</div><section class="panel"><div class="panel-title"><h2>Antrean dan riwayat hari ini</h2></div><div class="table-wrap"><table><thead><tr><th>Nomor / pelanggan</th><th>Layanan</th><th>Status</th><th>Estimasi</th><th>Tindakan</th></tr></thead><tbody>'+
 queue.map(t=>'<tr><td><b>'+no(t.number)+' · '+esc(t.name)+'</b><small>'+esc(t.reference||"—")+'</small></td><td>'+esc(t.service_name)+'<small>± '+t.duration+' menit layanan</small></td><td>'+pill(t.status)+'</td><td>'+esc(t.eta_at?date(t.eta_at,b.timezone):"—")+(t.customer_note?'<small>'+esc(t.customer_note)+'</small>':'')+'</td><td><div class="row-actions">'+(t.status==="waiting"?btn("Ubah estimasi","update_eta","outline small",'data-id="'+t.id+'" '+(!b.license_valid?"disabled":"")):t.status==="called"?btn("Mulai","start","primary small",'data-id="'+t.id+'"')+btn("Tidak hadir","skip","danger small",'data-id="'+t.id+'"'):t.status==="serving"?btn("Selesaikan","finish","primary small",'data-id="'+t.id+'"'):t.rating?esc(t.rating+"/5 ★"):"—")+'</div></td></tr>').join("")+'</tbody></table></div>'+(!queue.length?empty("Belum ada antrean yang disetujui."):"")+'</section>'
}
function services(){
 const s=editService;
 return head("Layanan usaha","Atur pilihan jasa, tarif dan durasi awal.")+'<div class="dashboard"><section class="panel"><h2>Daftar layanan</h2>'+data.services.map(s=>'<div class="service-card"><div><b>'+esc(s.name)+'</b><p>'+s.duration+' menit · '+esc(money(s.price))+'</p><span class="pill '+(s.enabled?"active":"suspended")+'">'+(s.enabled?"Aktif":"Nonaktif")+'</span></div><div class="row-actions">'+btn("Edit","edit-service","outline small",'data-id="'+s.id+'"')+btn(s.enabled?"Nonaktifkan":"Aktifkan","toggle-service","outline small",'data-id="'+s.id+'"')+'</div></div>').join("")+'</section><section class="panel"><h2>'+(s?"Edit layanan":"Tambah layanan")+'</h2><form id="service-form">'+field("Nama layanan","name","text",s?.name||"","required minlength=2 maxlength=60")+'<div class="form-grid" style="margin-top:15px">'+field("Durasi (menit)","duration","number",s?.duration||30,"required min=5 max=480")+field("Harga (Rp)","price","number",s?.price||0,"required min=0 max=100000000")+'</div><p>Harga 0 berarti harga ditentukan langsung.</p><button class="btn primary wide" type="submit">Simpan</button>'+(s?btn("Batal edit","cancel-edit","outline wide"):"")+'</form></section></div>'
}
function quality(){
 const st=data.stats,groups=["pending","waiting","called","serving","done","cancelled","rejected"].map(s=>[s,data.rows.filter(t=>t.status===s).length]),max=Math.max(1,...groups.map(g=>g[1]));
 return head("Kualitas pelayanan","Evaluasi efisiensi waktu tunggu dan pengalaman pelanggan.")+'<div class="kpis">'+kpi("Rata-rata waktu tunggu",st.avg_wait==null?"—":Number(st.avg_wait).toFixed(1)+" mnt","Dari permintaan hingga mulai","◷")+kpi("Durasi layanan",st.avg_service==null?"—":Number(st.avg_service).toFixed(1)+" mnt","Dari mulai hingga selesai","◴")+kpi("Layanan selesai",st.completed+" orang","Hari ini","✓")+kpi("Kepuasan",st.reviews?Number(st.rating).toFixed(1)+"/5":"—",st.reviews+" penilaian","★")+'</div><section class="panel"><h2>Distribusi status</h2>'+groups.map(([s,n])=>'<div class="bar-row"><span>'+esc(statuses[s])+'</span><div class="bar-track"><div style="width:'+n/max*100+'%"></div></div><b>'+n+'</b></div>').join("")+'</section>'
}
function settings(){
 const b=data.business;
 return head("Pengaturan usaha","Sesuaikan profil dan aturan kedatangan pelanggan.")+'<section class="panel"><form id="settings-form"><div class="form-grid">'+field("Nama usaha","name","text",b.name,"required maxlength=80")+'<label class="field">Kategori<select name="category">'+options(categories,b.category)+'</select></label>'+field("Alamat","address","text",b.address,"maxlength=160")+field("Kapasitas loket","capacity","number",b.capacity,"required min=1 max=10")+field("Datang lebih awal (menit)","lead_minutes","number",b.lead_minutes??10,"required min=0 max=120")+'<label class="field">Zona waktu<select name="timezone">'+[["Asia/Jayapura","WIT"],["Asia/Makassar","WITA"],["Asia/Jakarta","WIB"]].map(([v,l])=>'<option value="'+v+'" '+(v===b.timezone?"selected":"")+'>'+l+'</option>').join("")+'</select></label><label class="field full"><span><input type="checkbox" name="is_open" '+(b.operational_open?"checked":"")+'> Terima antrean baru</span><small>Menutup penerimaan tidak membatalkan antrean yang sudah ada.</small></label></div><div class="form-action"><button class="btn primary" type="submit">Simpan pengaturan</button></div></form></section>'
}
function merchantPage(){
 if(!session||!data)return merchantAuth();
 if(!data.business.license_valid&&view!=="queue"&&view!=="license")view="license";
 if(view==="queue")return dashboard();if(view==="qr")return qrPage();if(view==="services")return services();if(view==="quality")return quality();if(view==="settings")return settings();return licensePage()
}
function adminPage(){
 if(!session||!data)return '<div class="auth-wrap"><div class="auth-art"><span class="mark">Q</span><h2>Authenticator<br>QWIKAR</h2><p>Portal privat administrator platform. Kelola lisensi usaha tanpa mengakses antrean, data pelanggan, atau kata sandi pengelola.</p></div><section class="panel auth-form"><h2>Masuk administrator</h2><p>Gunakan akun administrator yang dikonfigurasi pada server.</p><form id="admin-login-form">'+(demo?'<div class="banner warning">Mode demo: tombol masuk tidak memerlukan akun asli.</div>':field("Username admin","username","text","","required autocomplete=username maxlength=128")+field("Kata sandi admin","password","password","","required autocomplete=current-password maxlength=256"))+'<button class="btn primary wide" type="submit" '+(!connected&&!demo?"disabled":"")+'>Masuk Authenticator</button></form></section></div>';
 const all=data.businesses,show=all.filter(x=>!filter||x.license_status===filter);
 return head("Authenticator · Lisensi usaha","Aktifkan, perpanjang, buat kode aktivasi, atau tangguhkan lisensi usaha.")+'<div class="kpis">'+kpi("Total usaha",all.length,"Akun terdaftar","▥")+kpi("Menunggu aktivasi",all.filter(x=>x.license_status==="pending").length,"Perlu ACC admin","◷")+kpi("Lisensi aktif",all.filter(x=>x.license_status==="active").length,"Akses pelayanan","✓")+kpi("Nonaktif",all.filter(x=>["suspended","expired"].includes(x.license_status)).length,"Kedaluwarsa / ditangguhkan","◇")+'</div>'+
 (issuedCode?'<section class="panel" style="margin-bottom:18px"><h2>Kode aktivasi baru</h2><p>Salin sekarang. Kode hanya dapat dilihat sekali, berlaku 7 hari dan hanya untuk usaha yang dipilih.</p><div class="code-box">'+esc(issuedCode)+'</div><div class="ticket-actions">'+btn("Salin kode","copy-code")+btn("Tutup kode","close-code","outline")+'</div></section>':'')+
 '<section class="panel"><div class="panel-title"><h2>Akun usaha</h2><select id="license-filter" style="max-width:210px"><option value="">Semua status</option>'+Object.entries(licenses).map(([v,t])=>'<option value="'+v+'" '+(v===filter?"selected":"")+'>'+esc(t)+'</option>').join("")+'</select></div><div class="table-wrap"><table class="admin-table"><thead><tr><th>Usaha / ID</th><th>Kategori</th><th>Status lisensi</th><th>Berlaku hingga</th><th>Tindakan</th></tr></thead><tbody>'+show.map(b=>'<tr><td><b>'+esc(b.name)+'</b><small>'+esc(b.slug)+'</small></td><td>'+esc(b.category)+'</td><td>'+pill(b.license_status,true)+'</td><td>'+esc(date(b.license_until))+'</td><td><div class="row-actions">'+btn(b.license_status==="active"?"Perpanjang":"Aktifkan","activate","primary small",'data-id="'+b.id+'"')+btn("Buat kode","code","outline small",'data-id="'+b.id+'"')+btn("Tangguhkan","suspend","danger small",'data-id="'+b.id+'" '+(b.license_status==="suspended"?"disabled":""))+'</div></td></tr>').join("")+'</tbody></table></div>'+(!show.length?empty("Belum ada usaha pada status ini."):"")+'</section><section class="panel" style="margin-top:18px"><h2>Riwayat lisensi</h2>'+((data.logs||[]).length?data.logs.slice(0,15).map(l=>'<div class="queue-line"><div class="queue-info"><b>'+esc(l.name)+' · '+esc(({activate:"Aktivasi/perpanjangan",suspend:"Penangguhan",code_issued:"Kode diterbitkan",code:"Kode diterbitkan",redeem:"Kode diaktifkan"})[l.action]||l.action)+'</b><small>'+date(l.created)+'</small></div></div>').join(""):empty("Belum ada aktivitas lisensi."))+'</section>'
}
function customerTicket(d){
 const t=d.own,b=d.business,e=eta(d),steps=["pending","waiting","called","serving","done"],idx=steps.indexOf(t.status),left=minLeft(t),lead=t.lead_minutes??b.lead_minutes??10,arrive=t.eta_at?Math.max(Number(t.eta_at)-lead*60000,0):null;
 if(t.status==="pending")return '<section class="panel"><div class="ticket-top"><span>PERMINTAAN ANDA</span>'+pill("pending")+'</div><div class="ticket-status-area"><span>Nomor antrean belum diterbitkan</span><strong>Menunggu persetujuan</strong><span>Petugas akan memberikan nomor dan perkiraan waktu.</span></div><h3>'+esc(t.service_name)+'</h3><p>Nama: '+esc(t.name)+'</p><div class="arrival warning"><h3>Belum perlu datang ke lokasi</h3><p>Tunggu sampai petugas menyetujui permintaan. Halaman ini memperbarui status otomatis setiap 5 detik.</p></div><div class="customer-actions">'+btn("Aktifkan notifikasi","notify","outline")+btn("Salin tautan tiket","share-ticket","outline")+btn("Batalkan","cancel","danger")+'</div></section>';
 if(["cancelled","rejected"].includes(t.status))return '<section class="panel"><h2>'+esc(t.status==="rejected"?"Permintaan tidak disetujui":"Antrean dibatalkan")+'</h2><p>'+esc(t.service_name)+'</p>'+(t.customer_note?'<div class="note-box"><strong>Keterangan petugas</strong>'+esc(t.customer_note)+'</div>':"")+'<div class="ticket-actions">'+btn("Ajukan antrean baru","new-ticket")+'</div></section>';
 const before=e.waiting.find(y=>y.id===t.id)?.ahead??0;
 let guidance=t.status==="called"?'<div class="arrival warning"><h3>Giliran Anda dipanggil!</h3><p>Silakan menuju lokasi atau tunjukkan nomor antrean kepada petugas. Hubungi usaha jika ada kendala.</p></div>':t.status==="serving"?'<div class="arrival"><h3>Anda sedang dilayani</h3><p>Perkiraan durasi layanan '+t.duration+' menit.</p></div>':t.status==="done"?'<div class="arrival"><h3>Layanan selesai</h3><p>Terima kasih telah menggunakan QWIKAR.</p></div>': '<div class="arrival '+(left!==null&&left<=lead?"warning":"")+'"><h3>'+esc(left===null?"Pantau giliran Anda":left===0?"Estimasi telah tiba — tunggu panggilan":left<=lead?"Bersiap menuju lokasi":"Belum perlu datang lebih awal")+'</h3>'+(arrive?'<b>'+date(arrive,b.timezone)+'</b>':'')+'<p>'+esc(left===null?"Petugas belum menetapkan waktu kedatangan. Pantau status.":left===0?"Perkiraan waktu sudah tiba, tetapi petugas belum memanggil. Pantau status terbaru; waktu dapat berubah.":left<=lead?"Waktu kedatangan yang disarankan sudah dekat. Sesuaikan dengan perjalanan Anda.":"Ini adalah waktu tiba yang disarankan petugas. Manfaatkan waktu menunggu di tempat lain.")+'</p></div>';
 return '<section class="panel"><div class="ticket-top"><span>NOMOR ANTREAN ANDA</span>'+pill(t.status)+'</div><div class="ticket-number">'+no(t.number)+'</div><div class="ticket-tags">'+esc(b.name)+' · '+esc(t.service_name)+'</div><div class="ticket-metrics"><div><span>Antrean di depan</span><b>'+num(before)+' orang</b></div><div><span>Estimasi tunggu petugas</span><b>'+esc(t.status==="waiting"?(left==null?"—":left+" menit"):t.status==="called"?"Sekarang":t.status==="serving"?"Dilayani":"Selesai")+'</b></div></div>'+(t.eta_at&&t.status==="waiting"?'<div class="wait-summary"><div><small>Perkiraan dilayani</small><b>'+time(t.eta_at,b.timezone)+'</b></div><div><small>Durasi pelayanan</small><b>'+t.duration+' menit</b></div></div>':"")+'<div class="progress">'+["ACC","Antre","Dipanggil","Dilayani","Selesai"].map((v,i)=>'<div class="step '+(i<=idx?"done":"")+'"><span>'+(i<idx?"✓":i+1)+'</span>'+v+'</div>').join("")+'</div>'+guidance+(t.customer_note?'<div class="note-box"><strong>Keterangan dari pengelola jasa</strong>'+esc(t.customer_note)+'</div>':"")+
 (t.status==="done"?'<h3 style="margin-top:20px">Nilai pelayanan</h3>'+(t.rating?'<p>Penilaian Anda '+t.rating+'/5. Terima kasih.</p>':'<div class="stars">'+[1,2,3,4,5].map(n=>'<button data-act="rating" data-value="'+n+'" aria-label="'+n+' bintang">'+n+' ★</button>').join("")+'</div>')+btn("Ambil antrean baru","new-ticket"):'<div class="customer-actions" style="margin-top:16px">'+btn("Aktifkan notifikasi","notify","outline")+btn("Salin tiket","share-ticket","outline")+(["waiting","called"].includes(t.status)?btn("Batalkan","cancel","danger"):"")+'</div>')+'</section>'
}
function customerPage(){
 if(!slug||!data)return head("Antrean pelanggan","Buka QR atau tautan yang diberikan usaha jasa.")+(demo?'<div class="panel"><h2>Pilih usaha demo</h2>'+dbDemo().businesses.map(b=>'<p>'+aBtn(b.name,link("customer",b.slug),"outline")+'</p>').join("")+'</div>':empty("Tidak ada usaha yang dipilih."));
 const d=data,b=d.business,e=eta(d);
 return '<section class="customer-hero"><span class="tagline">Antrean digital</span><h1>'+esc(b.name)+'</h1><p>'+esc(b.category)+' · '+esc(b.address||"Alamat belum dicantumkan")+'</p><span class="pill '+(b.is_open?"open":"closed")+'">'+(b.is_open?"Menerima permintaan antrean":"Penerimaan antrean tutup")+'</span></section>'+
 (d.own?customerTicket(d):'<section class="panel"><h2>Ajukan nomor antrean</h2><p>Isi data dan layanan. Pengelola akan menyetujui permintaan dan memberikan estimasi waktu tunggu sebelum nomor diterbitkan.</p><div class="wait-summary" style="margin-bottom:18px"><div><small>Menunggu giliran</small><b>'+e.waiting.length+' orang</b></div><div><small>Menunggu persetujuan</small><b>'+d.pending_count+' permintaan</b></div></div>'+
 '<form id="book-form"><h3>Pilih layanan</h3><div class="service-list">'+(d.services.length?d.services.map((s,i)=>'<label class="service-choice"><input type="radio" name="service_id" value="'+s.id+'" '+(i===0?"checked":"")+' required><span class="service-text"><b>'+esc(s.name)+'</b><small>Durasi awal ± '+s.duration+' menit</small></span><span class="price">'+esc(money(s.price))+'</span></label>').join(""):empty("Belum ada layanan aktif."))+'</div><h3 style="margin-top:20px">Data pelanggan</h3><div class="form-grid">'+field("Nama pelanggan","name","text","","required maxlength=60 placeholder=\"Nama Anda\"")+field("Referensi (opsional)","reference","text","","maxlength=50 placeholder=\"Plat / kode pelanggan\"")+'</div><p class="notice-text">Jangan masukkan data sensitif. Anda dapat menunggu di tempat lain sebelum dipanggil.</p><button type="submit" class="btn primary wide" '+(!b.is_open||!d.services.length?"disabled":"")+'>Kirim permintaan antrean</button></form></section>')
}
function render(){
 let page=portal==="merchant"?merchantPage():portal==="admin"?adminPage():customerPage();
 $("app").innerHTML=shell(page);
 $("announce").textContent=error||notice;
 if(portal==="merchant"&&view==="qr"&&data&&$("qr-image")){try{const qr=qrcode(0,"M");qr.addData(link("customer",data.business.slug));qr.make();$("qr-image").innerHTML='<img src="'+qr.createDataURL(6,4)+'" alt="QR halaman antrean '+esc(data.business.name)+'">'}catch(e){$("qr-image").textContent="QR tidak dapat dibuat; gunakan link."}}
}
function modal(type,item){
 modalType=type;modalItem=item;
 const admin=["activate","code"].includes(type),reject=type==="reject",d=$("dialog");
 let html;
 if(admin)html='<h2 class="sr-only">Lisensi</h2><p>'+esc(item.name)+' · '+esc(item.slug)+'</p><form id="dialog-form">'+field("Durasi lisensi (hari)","days","number",30,"required min=1 max=3650")+'<p class="notice-text">'+(type==="activate"?"Lisensi aktif langsung. Lisensi yang masih aktif diperpanjang dari tanggal berakhir.":"Kode berlaku 7 hari; durasi lisensi mulai berlaku setelah ditebus.")+'</p><button class="btn primary wide" type="submit">'+(type==="activate"?"Aktifkan / perpanjang":"Buat kode")+'</button></form>';
 else html='<p>'+esc(item.name)+' · '+esc(item.service_name)+'</p><form id="dialog-form">'+(!reject?'<div class="form-grid">'+field("Waktu tunggu dari sekarang (menit)","wait_minutes","number",type==="update_eta"?(minLeft(item)??15):Math.ceil(eta(data).newWait),"min=0 max=1440 required")+field("Durasi pelayanan (menit)","duration","number",item.duration,"min=5 max=480 required")+field("Disarankan tiba lebih awal (menit)","lead_minutes","number",item.lead_minutes??data.business.lead_minutes??10,"min=0 max=120 required")+'</div>':'')+'<label class="field">Keterangan untuk pelanggan<textarea name="customer_note" maxlength=300 rows=4 placeholder="'+(reject?"Jelaskan alasan, misalnya layanan penuh.":"Contoh: datang 10 menit sebelum giliran. Tunjukkan nomor di lokasi.")+'">'+esc(item.customer_note||"")+'</textarea></label><div id="arrival-preview" class="notice-text"></div><button type="submit" class="btn '+(reject?"danger":"primary")+' wide">'+(reject?"Tolak permintaan":type==="approve"?"ACC & terbitkan nomor":"Simpan estimasi baru")+'</button></form>';
 d.innerHTML='<div class="approval-body"><div class="approval-head"><h2>'+esc(({approve:"ACC permintaan",reject:"Tolak permintaan",update_eta:"Ubah estimasi",activate:"Aktivasi lisensi",code:"Buat kode aktivasi"})[type])+'</h2><button type="button" class="close-modal" data-act="close-dialog" aria-label="Tutup">×</button></div>'+html+'</div>';
 if(d.showModal)d.showModal();else d.setAttribute("open","");previewArrival()
}
function closeModal(){modalType="";modalItem=null;if($("dialog").close)$("dialog").close();else $("dialog").removeAttribute("open")}
function previewArrival(){if(!["approve","update_eta"].includes(modalType))return;let f=$("dialog-form"),w=Number(f.elements.wait_minutes.value),l=Number(f.elements.lead_minutes.value);$("arrival-preview").textContent="Perkiraan dilayani "+time(Date.now()+w*60000,data.business.timezone)+". Disarankan tiba "+time(Date.now()+Math.max(0,w-l)*60000,data.business.timezone)+"."}
async function refresh(force=false){
 if(busy||refreshing||(!force&&document.hidden)||(!force&&modalType))return;refreshing=true;
 try{
  if(portal==="merchant"&&session){const r=await api("owner");data=r;ownerSlug=r.business.slug;if(!data.business.license_valid&&view==="qr")view="license";connected=true;if(force||["queue","license","quality"].includes(view))render()}
  else if(portal==="admin"&&session){data=await api("admin_list");connected=true;if(force||!issuedCode)render()}
  else if(portal==="customer"&&slug){const previous=data?.own?.status,oldSig=JSON.stringify([data?.business?.is_open,data?.services]);const oldForm=$("book-form")?Object.fromEntries(new FormData($("book-form"))):null;data=await api("status",{slug,token:saved[slug]||null});connected=true;notifyStatus(data);if(force||data.own||previous||!$("book-form")||oldSig!==JSON.stringify([data.business.is_open,data.services])){render();if(oldForm&&$("book-form")){const f=$("book-form");for(const [k,v] of Object.entries(oldForm)){if(k==="service_id"){const r=Array.from(f.querySelectorAll("input[type=radio]")).find(x=>x.value===v);if(r)r.checked=true}else if(f.elements[k])f.elements[k].value=v}}}}
 }catch(e){connected=false;error=e.message;render()}finally{refreshing=false}
}
function notifyStatus(d){
 let t=d.own;if(!t)return;let left=minLeft(t),level=t.status==="waiting"?(left!==null&&left<=(t.lead_minutes??10)?"near":"approved"):t.status;
 const key=t.id+":"+level+":"+(t.eta_at??0);if(lastNotification===key)return;lastNotification=key;
 if(["called","near","approved","rejected","done"].includes(level)){let msg=({called:"Giliran Anda "+no(t.number)+" telah dipanggil.",near:"Waktu kedatangan Anda mendekat. Bersiap menuju lokasi.",approved:"Permintaan disetujui. Nomor "+no(t.number)+" telah diterbitkan.",rejected:"Permintaan belum dapat disetujui. Lihat keterangan petugas.",done:"Layanan Anda telah selesai."})[level];notice=msg;if("Notification" in window&&Notification.permission==="granted"){try{new Notification("QWIKAR",{body:msg})}catch{}}}
}
async function mutate(action,p={},message=""){
 if(busy)return;busy=true;error="";notice="";
 try{
 let payload=portal==="customer"?{slug,token:saved[slug]||null,...p}:p;
 let r=await api(action,payload);
 if(portal==="customer"&&r.token){saved[slug]=r.token;save(ticketkey,saved)}
 if(portal==="admin"&&r.code){issuedCode=r.code;delete r.code}
 data=r;if(action==="service_save")editService=null;
 notice=message;if(portal==="customer")notifyStatus(data);closeModal();
 }catch(e){error=e.message;closeModal()}finally{busy=false;render()}
}
async function copy(text){try{await navigator.clipboard.writeText(text);notice="Berhasil disalin."}catch{window.prompt("Salin:",text)}render()}
document.addEventListener("click",async e=>{
 let el=e.target.closest("[data-act],[data-go]");if(!el||el.disabled)return;e.preventDefault();
 if(el.dataset.go){view=el.dataset.go;notice=error="";render();window.scrollTo({top:0,behavior:"smooth"});return}
 const a=el.dataset.act,id=Number(el.dataset.id);
 if(a==="menu"){$("sidebar")?.classList.toggle("open");$("overlay")?.classList.toggle("open");return}
 if(a==="dismiss"){notice=error="";render();return}
 if(a==="login-view"||a==="register-view"){authView=a==="login-view"?"login":"register";notice=error="";render();return}
 if(a==="qr"||a==="license"){view=a;render();return}
 if(a==="close-dialog"){closeModal();return}
 if(a==="copy-link"){await copy(link("customer",data.business.slug));return}
 if(a==="download-qr"){let img=$("qr-image")?.querySelector("img");if(!img)return;let a=document.createElement("a");a.href=img.src;a.download="QWIKAR-"+data.business.slug+".gif";a.click();return}
 if(a==="copy-code"){await copy(issuedCode);return}
 if(a==="close-code"){issuedCode="";render();return}
 if(["activate","code"].includes(a)){modal(a,data.businesses.find(b=>b.id===id));return}
 if(a==="suspend"){if(confirm("Tangguhkan lisensi? Usaha tidak dapat menerima antrean baru."))await mutate("admin_suspend",{business_id:id},"Lisensi ditangguhkan.");return}
 if(["approve","reject","update_eta"].includes(a)){modal(a,data.rows.find(t=>t.id===id));return}
 if(a==="call"){const t=eta(data).waiting[0];if(t&&minLeft(t)!==null&&minLeft(t)>10&&!confirm("Estimasi pelanggan masih lebih dari 10 menit. Pastikan pelanggan siap sebelum memanggil. Lanjutkan?"))return;await mutate("call",{},"Antrean berikutnya dipanggil.");return}
 if(["start","finish","skip"].includes(a)){if(a!=="skip"||confirm("Pelanggan tidak hadir?"))await mutate(a,{id},a==="start"?"Pelayanan dimulai.":a==="finish"?"Pelayanan selesai.":"Antrean dibatalkan.");return}
 if(a==="edit-service"){editService=data.services.find(s=>s.id===id);render();return}
 if(a==="cancel-edit"){editService=null;render();return}
 if(a==="toggle-service"){await mutate("service_toggle",{id},"Status layanan diperbarui.");return}
 if(a==="refresh"){await refresh(true);return}
 if(a==="share-ticket"){await copy(link("customer",slug,true));return}
 if(a==="notify"){try{if(!("Notification" in window))throw Error();const p=await Notification.requestPermission();notice=p==="granted"?"Notifikasi aktif selama halaman dibuka.":"Notifikasi belum diizinkan."}catch{notice="Browser tidak mendukung notifikasi. Pantau halaman ini."}render();return}
 if(a==="cancel"){if(confirm("Batalkan permintaan atau antrean Anda?"))await mutate("cancel",{},"Antrean dibatalkan.");return}
 if(a==="rating"){await mutate("rating",{rating:Number(el.dataset.value)},"Terima kasih atas penilaian Anda.");return}
 if(a==="new-ticket"){delete saved[slug];save(ticketkey,saved);data.own=null;notice="";render();return}
 if(a==="logout"){try{await api(portal==="admin"?"admin_logout":"logout")}catch{}sessionExpired();notice=error="";render();return}
});
document.addEventListener("input",e=>{if(e.target.closest("#dialog-form"))previewArrival()});
document.addEventListener("change",e=>{if(e.target.id==="license-filter"){filter=e.target.value;render()}});
$("dialog").addEventListener("close",()=>{modalType="";modalItem=null});
document.addEventListener("submit",async e=>{
 e.preventDefault();if(busy)return;const f=e.target,p=Object.fromEntries(new FormData(f));
 if(f.id==="dialog-form"){
  if(!modalItem)return;const a=modalType,item=modalItem;
  if(["activate","code"].includes(a)){await mutate(a==="activate"?"admin_activate":"admin_code",{business_id:item.id,...p},a==="activate"?"Lisensi berhasil diaktifkan.":"Kode aktivasi berhasil dibuat.");return}
  await mutate(a,{id:item.id,...p},a==="approve"?"Permintaan di-ACC. Nomor dan waktu telah dikirim ke tiket pelanggan.":a==="reject"?"Permintaan ditolak.":"Estimasi telah diperbarui.");return
 }
 if(f.id==="book-form"){await mutate("book",p,"Permintaan berhasil dikirim. Tunggu ACC dari petugas.");return}
 if(f.id==="service-form"){await mutate("service_save",{...p,id:editService?.id??null},"Layanan disimpan.");return}
 if(f.id==="settings-form"){await mutate("settings",{...p,is_open:f.elements.is_open.checked},"Pengaturan disimpan.");return}
 if(f.id==="redeem-form"){await mutate("redeem",p,"Lisensi berhasil diaktifkan.");if(data?.business?.license_valid){view="queue";render()}return}
 if(["login-form","register-form","admin-login-form"].includes(f.id)){
  busy=true;error="";notice="";
  try{const r=await api(f.id==="admin-login-form"?"admin_login":f.id==="register-form"?"register":"login",p);session=r.session;setSession(session);if(portal==="admin"){data=await api("admin_list")}else{ownerSlug=r.slug;data=await api("owner");view=data.business.license_valid?"queue":"license"}notice=f.id==="register-form"?"Pendaftaran berhasil. Tunggu aktivasi lisensi.":"Selamat datang."}
  catch(e){error=e.message;sessionExpired()}finally{busy=false;render()}
 }
});
async function init(){
 if(demo)connected=true;else{try{let r=await fetch("/api/qwikar",{cache:"no-store"});connected=r.ok}catch{}}
 if(portal==="merchant"&&session){try{data=await api("owner");ownerSlug=data.business.slug;view=data.business.license_valid?"queue":"license"}catch(e){error=e.message;sessionExpired()}}
 if(portal==="admin"&&session){try{data=await api("admin_list")}catch(e){error=e.message;sessionExpired()}}
 if(portal==="customer"&&slug){try{data=await api("status",{slug,token:saved[slug]||null});connected=true;notifyStatus(data)}catch(e){error=e.message}}
 render();setInterval(()=>refresh(false),5000)
}
init();
