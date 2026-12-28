// Local static demo only. Does not implement real API or read secrets.
import http from "node:http";
import { readFile } from "node:fs/promises";
const files={"/":"/index.html","/index.html":"/index.html","/authenticator.html":"/authenticator.html","/customer.html":"/customer.html","/assets/styles.css":"/assets/styles.css","/assets/app.js":"/assets/app.js","/assets/qrcode.js":"/assets/qrcode.js"};
const mime={".html":"text/html; charset=utf-8",".css":"text/css; charset=utf-8",".js":"text/javascript; charset=utf-8"};
http.createServer(async(req,res)=>{
 try{let u=new URL(req.url,"http://127.0.0.1:4173");const f=files[u.pathname];if(!f){res.writeHead(404);res.end("Not found");return}if(!u.searchParams.has("demo")&&f.endsWith(".html")){u.searchParams.set("demo","1");res.writeHead(302,{Location:u.pathname+u.search});res.end();return}const data=await readFile(new URL("."+f,import.meta.url));res.writeHead(200,{"Content-Type":mime[f.slice(f.lastIndexOf("."))],"Cache-Control":"no-store"});res.end(data)}catch{res.writeHead(500);res.end("Error")}
}).listen(4173,"127.0.0.1",()=>console.log("QWIKAR local demo: http://127.0.0.1:4173/?demo=1"));
