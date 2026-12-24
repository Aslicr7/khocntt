import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {randomUUID} from 'node:crypto'
const dir=mkdtempSync(join(tmpdir(),'stock-')),pw=randomUUID(),origin='http://127.0.0.1:19368'
let child
async function start(){
 child=spawn(process.execPath,['server.mjs'],{stdio:['ignore','pipe','inherit'],env:{...process.env,PORT:'19368',ADMIN_PASSWORD:pw,ORIGIN:origin,DATA_DIR:dir}})
 await Promise.race([once(child.stdout,'data'),once(child,'exit').then(()=>{throw Error('startup failed')})])
}
async function stop(){if(child?.exitCode===null&&!child.killed){child.kill();await once(child,'exit')}}
function client(){
 let cookie=''
 return async (action,body,status=200)=>{
  const res=await fetch(origin+'/api/'+action,{method:body?'POST':'GET',headers:{origin,cookie,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined})
  if(res.headers.has('set-cookie'))cookie=res.headers.get('set-cookie').split(';')[0]
  const state=await res.json()
  assert.equal(res.status,status,action+': '+state.error)
  return state
 }
}
try{
 await start()
 const a=client(),b=client()
 await b('state',null,401)
 const login={username:'admin',password:pw}
 let s=await a('login',login)
 assert.equal(s.data.stock.length,0);assert.equal(s.data.categories.length,11);assert.equal(s.data.locations[0].code,'VT-001')
 s=await a('create',{version:s.version,username:'demo',name:'Người dùng',password:pw})
 await b('login',{username:'demo',password:pw})
 await b('catalog',{version:s.version},403)
 s=await a('catalog',{version:s.version,categories:s.data.categories,locations:s.data.locations})
 const c=s.data.categories.find(x=>x.code==='CPU')
 const row={cat:c.id,values:Object.fromEntries(c.attrs.map(x=>[x.id,x.values[0].id])),locId:s.data.locations[0].id,qty:2}
 await b('receive',{version:s.version,rows:[row,{...row,qty:-1}]},400)
 assert.equal((await a('state')).data.stock.length,0)
 s=await b('receive',{version:s.version,rows:[row],user:'admin'})
 const r=(await a('state')).data.stock[0]
 assert.equal(r.units[0].code,'CPU-0001');assert.equal(r.units[0].receivedBy,'demo')
 const body={version:s.version,id:r.id,codes:['CPU-0001'],recipient:'Phòng A'}
 await a('issue',body)
 await b('issue',body,409)
 s=await b('state')
 assert.equal(s.data.stock[0].qty,1);assert.equal(s.data.stock[0].units[0].issuedBy,'admin')
 await b('issue',{...body,version:s.version},409)
 await a('toggle',{version:s.version,username:'demo'})
 await b('state',null,401)
 await stop();await start()
 s=await a('login',login)
 assert.equal(s.data.stock[0].qty,1)
 assert.equal(s.data.stock[0].units[0].recipient,'Phòng A')
 console.log('PASS: empty seed, accounts, shared stock, version conflicts, history, restart')
}finally{await stop();rmSync(dir,{recursive:true,force:true})}


