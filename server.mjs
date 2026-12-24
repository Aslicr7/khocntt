import {DatabaseSync} from 'node:sqlite'
import {createServer} from 'node:http'
import {randomBytes,scrypt,timingSafeEqual} from 'node:crypto'
import {promisify} from 'node:util'
import {readFileSync,mkdirSync} from 'node:fs'
import {join} from 'node:path'
import {catalog,receive,issue,username,label,check} from './model.mjs'
const port=Number(process.env.PORT||9368)
const dir=process.env.DATA_DIR||'./data'
const origin=process.env.ORIGIN||'http://127.0.0.1:'+port
const html=readFileSync(new URL('./index.html',import.meta.url))
const random=()=>randomBytes(32).toString('hex')
const derive=promisify(scrypt)
async function password(pw,salt=random()){
 check(typeof pw==='string'&&pw.length>=10&&pw.length<=128,'Mật khẩu cần 10–128 ký tự.')
 return [salt,await derive(pw,salt,64)]
}
process.umask(0o077)
mkdirSync(dir,{recursive:true})
const db=new DatabaseSync(join(dir,'stock.db'))
db.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS inventory(id INTEGER PRIMARY KEY CHECK(id=1), version INTEGER, content TEXT); CREATE TABLE IF NOT EXISTS users(username TEXT PRIMARY KEY,name TEXT,role TEXT,active INTEGER,salt TEXT,hash BLOB); CREATE TABLE IF NOT EXISTS events(version INTEGER PRIMARY KEY,actor TEXT,action TEXT,stamp TEXT)')
const get=()=>db.prepare('SELECT * FROM inventory WHERE id=1').get()
const user=u=>db.prepare('SELECT * FROM users WHERE username=?').get(u)
function tx(fn){
 db.exec('BEGIN IMMEDIATE')
 try{fn();db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}
}
if(!get()){
 const seed=JSON.parse(readFileSync(new URL('./seed.json',import.meta.url)))
 catalog(seed);check(seed.stock.length===0)
 const initial=process.env.ADMIN_PASSWORD
 if(!initial||initial.length<12)throw Error('Đặt ADMIN_PASSWORD từ 12 ký tự khi tạo kho lần đầu.')
 const creds=await password(initial)
 tx(()=>{
  db.prepare('INSERT INTO inventory VALUES(1,1,?)').run(JSON.stringify(seed))
  db.prepare("INSERT INTO users VALUES('admin','Quản trị viên','admin',1,?,?)").run(...creds)
 })
}
delete process.env.ADMIN_PASSWORD
const sessions=new Map(),attempts=new Map()
const cookie='; HttpOnly; SameSite=Strict; Path=/'+(origin.startsWith('https://')?'; Secure':'')
setInterval(()=>{for(const [k,v] of [...sessions,...attempts])if(v.until<Date.now()){sessions.delete(k);attempts.delete(k)}},60000).unref()
function view(me){
 const {version,content}=get()
 const accounts=db.prepare('SELECT username,name,role,active FROM users').all().map(a=>({...a,active:!!a.active}))
 return {version,me,data:{...JSON.parse(content),accounts}}
}
function active(token){
 const s=sessions.get(token)
 check(s&&s.until>Date.now()&&user(s.me)?.active,'Vui lòng đăng nhập lại.',401)
 return s.me
}
async function body(req){
 check(req.headers.origin===origin&&req.headers['content-type']==='application/json','Nguồn gửi không hợp lệ.',403)
 const chunks=[];let size=0
 for await(const part of req){size+=part.length;check(size<=5*1024*1024,'Tệp quá lớn.',413);chunks.push(part)}
 try{return JSON.parse(Buffer.concat(chunks).toString())}catch{check(false)}
}
const server=createServer(async(req,res)=>{
 res.setHeader('Cache-Control','no-store')
 res.setHeader('X-Content-Type-Options','nosniff')
 res.setHeader('X-Frame-Options','DENY')
 const send=(obj,status=200)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(obj))}
 try{
  const url=req.url
  if(url==='/'&&['GET','HEAD'].includes(req.method)){
   res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});return res.end(html)
  }
  const token=/(?:^|; *)sid=([a-f0-9]{64})/.exec(req.headers.cookie||'')?.[1]
  if(req.method==='GET'&&url==='/api/state'){
   const me=active(token)
   if(req.headers['x-version']===String(db.prepare('SELECT version FROM inventory').get().version))return send({me})
   return send(view(me))
  }
  check(req.method==='POST'&&url.startsWith('/api/'),'Không tìm thấy.',404)
  const b=await body(req)
  if(url==='/api/logout'){
   sessions.delete(token);res.setHeader('Set-Cookie','sid=; Max-Age=0'+cookie);return send({})
  }
  if(url==='/api/login'){
   const ip=req.headers['x-real-ip']||req.socket.remoteAddress
   let a=attempts.get(ip)
   if(!a||a.until<Date.now()){a={n:0,until:Date.now()+60000};attempts.set(ip,a)}
   check(++a.n<=15,'Thử lại sau một phút.',429)
   const u=user(username(b.username))
   const [,hash]=await password(b.password,u?.salt)
   check(u?.active&&timingSafeEqual(hash,u.hash)&&user(u.username)?.salt===u.salt,'Sai tài khoản, mật khẩu hoặc tài khoản đã khóa.',401)
   const key=random();sessions.delete(token);sessions.set(key,{me:u.username,until:Date.now()+28800000})
   res.setHeader('Set-Cookie','sid='+key+cookie);return send(view(u.username))
  }
  const me=active(token),action=url.slice(5)
  if(req.headers['x-actor'])check(req.headers['x-actor']===me,'Phiên đăng nhập đã thay đổi.',401)
  if(!['receive','issue'].includes(action))check(user(me).role==='admin','Không có quyền.',403)
  const creds=['create','password'].includes(action)?await password(b.password):null
  active(token)
  tx(()=>{
   const {version,content}=get()
   check(b.version===version,'Kho vừa được người khác cập nhật. Hãy kiểm tra lại trước khi thực hiện.',409)
   const d=JSON.parse(content),stamp=new Date().toISOString()
   if(action==='receive')receive(d,b.rows,me,stamp)
   else if(action==='issue')issue(d,b,me,stamp)
   else if(action==='catalog'){
    const old={...d}
    d.categories=b.categories;d.locations=b.locations;catalog(d,old)
   }else{
    const id=username(b.username),u=user(id)
    if(action==='create'){
     check(!u,'Tên đăng nhập đã tồn tại.')
     db.prepare("INSERT INTO users VALUES(?,?,'user',1,?,?)").run(id,label(b.name),...creds)
    }else if(action==='password'&&u)db.prepare('UPDATE users SET salt=?,hash=? WHERE username=?').run(...creds,id)
    else if(action==='toggle'&&u?.role==='user')db.prepare('UPDATE users SET active=1-active WHERE username=?').run(id)
    else check(false)
   }
   db.prepare('UPDATE inventory SET content=?,version=version+1 WHERE id=1').run(JSON.stringify(d))
   db.prepare('INSERT INTO events VALUES(?,?,?,?)').run(version+1,me,action,stamp)
  })
  if(['password','toggle'].includes(action))for(const [key,s] of sessions)if(s.me===b.username&&key!==token)sessions.delete(key)
  send(view(me))
 }catch(e){
  if(!e.status)console.error(e.message)
  send({error:e.status?e.message:'Không thể xử lý yêu cầu. Kiểm tra lại dữ liệu.'},e.status||500)
 }
})
server.listen(port,'127.0.0.1',()=>console.log('Kho CNTT '+origin))


