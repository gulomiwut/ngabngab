import test from "node:test";
import assert from "node:assert/strict";
import handler from "../api/qwikar.js";
Object.assign(process.env,{SUPABASE_URL:"https://example.supabase.co",SUPABASE_SERVICE_ROLE_KEY:"test-secret",QWIKAR_ADMIN_USERNAME:"admin-test",QWIKAR_ADMIN_PASSWORD:"strong-admin-test-123!"});
const calls=[];let storedHash;
const originalFetch=globalThis.fetch;
globalThis.fetch=async(url,options)=>{
 const {p_action,p}=JSON.parse(options.body);calls.push({p_action,p});
 const out=p_action==="rate"?{ok:true}:p_action==="register"?(storedHash=p.password_hash,{ok:true,slug:p.slug}):p_action==="auth_lookup"?{id:1,password_hash:storedHash}:p_action==="login_session"?{ok:true,slug:"test-usaha"}:p_action.startsWith("admin_")?{ok:true,businesses:[],logs:[]}:{business:{slug:"test-usaha"},services:[],active:[],rows:[],stats:{}};
 return Response.json(out);
};
const dispatch=async(body,authorization,origin="https://app.test")=>{
 let status=200,data,headers={};
 await handler({method:"POST",headers:{host:"app.test",origin,authorization,"x-forwarded-for":"192.0.2.1"},body},{setHeader(k,v){headers[k]=v},status(v){status=v;return this},json(v){data=v;return this}});
 return {status,data,headers};
};
test("admin and merchant credential handling, license codes, pending booking and approval validation",async()=>{
 try{
 assert.equal((await dispatch({action:"admin_login",username:"admin-test",password:"wrong"})).status,401);
 const adm=await dispatch({action:"admin_login",username:"admin-test",password:"strong-admin-test-123!"});assert.equal(adm.status,200);assert.match(adm.data.session,/^[a-f0-9]{64}$/);assert.notEqual(calls.at(-1).p.session_hash,adm.data.session);
 const auth="Bearer "+adm.data.session;
 assert.equal((await dispatch({action:"admin_list"})).status,401);
 assert.equal((await dispatch({action:"admin_activate",business_id:1,days:0},auth)).status,400);
 const code=await dispatch({action:"admin_code",business_id:1,days:30},auth);assert.match(code.data.code,/^QW-[A-F0-9]{24}$/);assert.notEqual(calls.at(-1).p.code_hash,code.data.code);
 const registration=await dispatch({action:"register",slug:"test-usaha",name:"Test",category:"Laundry",timezone:"Asia/Jayapura",capacity:2,password:"very-secure-test"});assert.equal(registration.status,200);assert.notEqual(storedHash,"very-secure-test");
 const owner="Bearer "+registration.data.session;
 const booking=await dispatch({action:"book",slug:"test-usaha",name:"Customer",service_id:1});assert.equal(booking.status,200);assert.match(booking.data.token,/^[a-f0-9-]{36}$/);
 assert.equal((await dispatch({action:"approve",id:1,wait_minutes:25,duration:30,lead_minutes:10})).status,401);
 assert.equal((await dispatch({action:"approve",id:1,wait_minutes:-1,duration:30,lead_minutes:10},owner)).status,400);
 assert.equal((await dispatch({action:"approve",id:1,wait_minutes:0,duration:30,lead_minutes:10,customer_note:"Datang ketika dipanggil"},owner)).status,200);
 assert.equal(calls.at(-1).p.wait_minutes,0);assert.equal(calls.at(-1).p.customer_note,"Datang ketika dipanggil");
 assert.equal((await dispatch({action:"redeem",code:"NOT-A-CODE"},owner)).status,400);
 assert.equal((await dispatch({action:"redeem",code:code.data.code},owner)).status,200);
 assert.notEqual(calls.at(-1).p.code_hash,code.data.code);
 assert.equal((await dispatch({action:"call"},owner,"https://external.test")).status,403);
 assert.equal(booking.headers["Cache-Control"],"no-store, private");
 }finally{globalThis.fetch=originalFetch}
});
