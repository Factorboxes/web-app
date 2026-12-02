const {PGlite}=require('@electric-sql/pglite'),fs=require('fs'),ts=require('typescript'),assert=require('node:assert/strict');
(async()=>{
 const pg=new PGlite(); await pg.exec('CREATE ROLE anon;CREATE ROLE authenticated;');
 for(const f of ['01-schema.sql','02-products.sql','04-order-numbers.sql','18-coupon-quotas.sql','19-special-coupons.sql'])await pg.exec(fs.readFileSync('supabase/'+f,'utf8'));
 const database={prepare(sql){return {bind(...v){this.v=v;return this},async exec(){let i=0;return pg.query(sql.replaceAll('?',()=>'$'+(++i)),this.v||[])},async first(){return(await this.exec()).rows[0]||null},async all(){return {results:(await this.exec()).rows}},async run(){return this.exec()}}},async batch(qs){await pg.exec('BEGIN');try{for(const q of qs)await q.exec();await pg.exec('COMMIT')}catch(e){await pg.exec('ROLLBACK');throw e}}};
 const mods={'./database':{database},'./member':{identity:async()=>null},'./admin-permissions':{permissionKeys:[],parsePermissions:()=>[]},'./packing-source.json':JSON.parse(fs.readFileSync('lib/packing-source.json')),'@/lib/notifications/server':{kickNotifications(){}},'@/lib/member':{identity:async()=>null},'@/lib/carriers-server':{getCarriers:async()=>[]},zod:require('zod')};
 function load(file){const exports={};new Function('exports','require',ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText)(exports,k=>{if(!(k in mods))throw Error('Missing module '+k);return mods[k]});return exports;}
 mods['./mixed-packing']=load('lib/mixed-packing.ts');const c=mods['./catalog']=mods['@/lib/catalog']=load('lib/catalog.ts'); const server=mods['@/lib/server']=load('lib/server.ts');
 const settings={...c.defaultSettings,pricingReady:true,shippingPerParcel:150};
 const item=(id,qty)=>({...c.initialProducts.find(p=>p.id===id),qty});
 assert.equal(c.initialProducts.length,44);

 for(const [i,b] of c.tierThresholds.entries()){
  for(const d of [-1,0,1]){
   const t=c.totals([{price:b*100+d,qty:1}],settings);
   assert.equal(t.tierIndex,d<0?Math.max(0,i-1):i);
   assert.equal(t.shippingReady,b*100+d>=39900);assert.equal(t.shipping,0);
  }
 }
 assert.equal(c.initialProducts.filter(p=>p.tiers[0]!==p.tiers[4]).length,44);
 const basket=[item('A',1000),item('B',250)];
 const t=c.totals(basket,settings);
 assert.equal(t.tierIndex,1);assert.equal(t.tierSubtotal,212000+80250);
 assert.equal(t.shippingReady,true);assert(t.parcelGroups.every(g=>g.weightKg<=25));
 assert.equal(c.totals([item('C',100)],settings).total,50100);
 await pg.exec(fs.readFileSync('supabase/23-single-price-parcel-shipping.sql','utf8'));
 await pg.exec(fs.readFileSync('supabase/dec02-fruit-and-standard.sql','utf8'));
 for(const [n,v] of [399,3000,7500,15000,25000].entries())for(const delta of [-1,0,1]){
 const result=c.totals([item('FRUIT-C9',1),{price:v*100-1050+delta,qty:1}],settings);
 assert.equal(result.pricedItems[0].price,[1050,990,950,910,890][delta<0?Math.max(0,n-1):n]);}
 const live=await server.catalog();
 for(const seed of c.initialProducts.slice(0,44)){const actual=live.products.find(x=>x.id===seed.id);assert.equal(actual.active,1);assert.deepEqual(actual.tiers,seed.tiers);}
 assert.deepEqual(live.products.find(x=>x.id==='S-KERRY').tiers,[822,782,722,682,642]);
 await pg.query("INSERT INTO settings(id,value) VALUES('shop',$1) ON CONFLICT(id) DO UPDATE SET value=excluded.value",[JSON.stringify(settings)]);
 mods['@/lib/carriers']=load('lib/carriers.ts');mods['./server']=server;mods['./coupon-rules']=load('lib/coupon-rules.ts');mods['@/lib/coupons']=load('lib/coupons.ts');
 const route=load('app/api/shop/route.ts');
 const request=body=>new Request('https://shop.test/api/shop',{method:'POST',headers:{origin:'https://shop.test','content-type':'application/json'},body:JSON.stringify(body)});
 const input={action:'order',key:crypto.randomUUID(),customer:'Test buyer',phone:'0812345678',address:'Test shipping address',postcode:'10110',tax:'',items:[{id:'SX',qty:1000},{id:'A',qty:400}],total:1,shipping:1};

 let response=await route.POST(request({...input,items:[{id:'SX',qty:1}]}));assert.equal(response.status,400);
 response=await route.POST(request({...input,items:[{id:'A',qty:1000},{id:'B',qty:250}]}));assert.equal(response.status,200,JSON.stringify(await response.clone().json()));
 const order=(await pg.query('SELECT * FROM orders WHERE id=$1',[input.key])).rows[0];
 assert.equal(order.total,292250);assert.equal(order.shipping,0);assert.equal(order.vat,19119);
 assert.deepEqual(JSON.parse(order.items).map(i=>i.price),[212,321]);
 await pg.exec("INSERT INTO coupons(code,kind,value,minimum,active,scope) VALUES('R5','percent',500,0,1,'regular')");
 response=await route.POST(request({...input,key:crypto.randomUUID(),items:[{id:'C',qty:80}],coupon:'R5'}));
 assert.equal(response.status,200,JSON.stringify(await response.clone().json()));assert.equal((await response.json()).order.total,38076);
 const k=crypto.randomUUID();response=await route.POST(request({...input,key:k,items:[{id:'FRUIT-C9',qty:100},{id:'A',qty:100}]}));assert.equal(response.status,200);const mixed=(await pg.query('SELECT * FROM orders WHERE id=$1',[k])).rows[0];assert.deepEqual(JSON.parse(mixed.items).map(i=>[i.price,i.tierIndex]),[[1050,0],[212,1]]);assert.equal(mixed.total,126200);
 await pg.close(); console.log('PASS: tier boundaries, 44 tiered products, mixed cart, minimum, free shipping, order API, VAT and coupon.');
})().catch(e=>{console.error(e);process.exit(1)});
