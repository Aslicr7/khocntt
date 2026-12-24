import { randomUUID } from 'node:crypto'
export function check(ok,message='Dữ liệu không hợp lệ.',status=400){
 if(!ok) throw Object.assign(new Error(message),{status})
}
export function label(s,max=100){
 check(typeof s==='string' && s.trim() && s.length<=max)
 return s.trim()
}
export function username(s){
 check(typeof s==='string' && /^[a-z0-9][a-z0-9._-]{2,31}$/.test(s))
 return s
}
function list(items){
 check(Array.isArray(items))
 const ids=new Set(),names=new Set()
 for(const item of items){
  check(typeof item.id==='string' && /^[a-z0-9_-]{1,80}$/i.test(item.id) && !Object.hasOwn(Object.prototype,item.id))
  const key=label(item.name).toLowerCase()
  check(!ids.has(item.id)&&!names.has(key),'Tên hoặc mã bị trùng.')
  ids.add(item.id); names.add(key)
 }
}
export function catalog(d,old){
 list(d.categories);list(d.locations)
 const codes=new Set(),places=new Set()
 for(const c of d.categories){
  check(/^[A-Z][A-Z0-9]{0,11}$/.test(label(c.code)) && !codes.has(c.code),'Mã danh mục không hợp lệ hoặc bị trùng.')
  codes.add(c.code);list(c.attrs)
  for(const a of c.attrs) list(a.values)
  const prev=old?.categories.find(x=>x.id===c.id)
  c.nextUnit=prev?.nextUnit??1
 }
 d.nextLocation=old?.nextLocation||1
 for(const l of d.locations){
  check(/^VT-\d{3,12}$/.test(label(l.code)))
  const n=Number(l.code.slice(3))
  check(n>0&&!places.has(n),'Trùng mã vị trí.');places.add(n)
  const prev=old?.locations.find(x=>x.id===l.id)
  if(prev)check(prev.code===l.code)
  d.nextLocation=Math.max(d.nextLocation,n+1)
 }
 for(const r of d.stock){
  const c=d.categories.find(x=>x.id===r.cat)
  check(c&&d.locations.some(l=>l.id===r.locId),'Vị trí hoặc danh mục đã có lịch sử.')
  if(old)check(old.categories.find(x=>x.id===r.cat)?.code===c.code,'Không thể đổi mã đã sử dụng.')
  for(const [k,v] of Object.entries(r.values))check(c.attrs.find(a=>a.id===k)?.values.some(x=>x.id===v),'Thuộc tính đã được sử dụng.')
 }
}
export function receive(d,rows,user,stamp){
 check(Array.isArray(rows)&&rows.length>0)
 let total=0
 for(const {cat,locId,qty,note='',values} of rows){
  const c=d.categories.find(x=>x.id===cat)
  check(c&&d.locations.some(l=>l.id===locId))
  check(Number.isInteger(qty)&&qty>=1&&qty<=1000&&(total+=qty)<=5000)
  check(typeof note==='string'&&note.length<=500)
  check(values&&Object.keys(values).length===c.attrs.length&&c.attrs.every(a=>a.values.some(v=>v.id===values[a.id])),'Thông số không thuộc danh mục.')
  let r=d.stock.find(x=>x.cat===cat&&x.locId===locId&&Object.keys(x.values).length===c.attrs.length&&c.attrs.every(a=>x.values[a.id]===values[a.id]))
  if(!r){r={id:randomUUID(),cat,values,locId,qty:0,units:[]};d.stock.push(r)}
  for(let i=0;i<qty;i++)r.units.push({code:c.code+'-'+String(c.nextUnit++).padStart(4,'0'),note,receivedBy:user,receivedAt:stamp,issuedBy:'',issuedAt:'',recipient:''})
  r.qty+=qty;r.updated=stamp;r.user=user
 }
}
export function issue(d,b,user,stamp){
 const r=d.stock.find(x=>x.id===b.id), recipient=label(b.recipient,150)
 check(r&&Array.isArray(b.codes)&&b.codes.length)
 const codes=new Set(b.codes),units=r.units.filter(u=>codes.has(u.code)&&!u.issuedAt)
 check(units.length===b.codes.length,'Thiết bị đã xuất hoặc mã không đúng.',409)
 for(const u of units)Object.assign(u,{issuedBy:user,issuedAt:stamp,recipient})
 r.qty-=units.length;r.updated=stamp;r.user=user
}

