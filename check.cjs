const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=fs.existsSync(path.join(__dirname,'dist/index.html'))?path.join(__dirname,'dist'):__dirname;
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
const html=read('index.html'), app=read('app.js'),data=JSON.parse(read('assets/data/layers.json'));
const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);assert.equal(ids.length,new Set(ids).size,'Duplicate HTML IDs');
for(const m of html.matchAll(/(?:src|href)="([^"]+)"/g))if(!/^(https?:|#)/.test(m[1]))assert(fs.existsSync(path.join(root,m[1])),m[1]);
for(const id of ['geology','points','lines','polygons'])assert(html.includes('data-source="'+id+'"'));
const raw={};
for(const [id,count,types] of [['points',17,['Point']],['lines',15,['LineString','MultiLineString']],['polygons',17,['Polygon','MultiPolygon']]]){
 const d=JSON.parse(read('assets/data/'+id+'.geojson'));raw[id]=d;
 assert.equal(d.type,'FeatureCollection');assert.equal(d.features.length,count);
 for(const f of d.features){assert(types.includes(f.geometry.type));assert(f.properties.source&&f.properties.name);}
}
assert.equal(data.district.name,'Мелеузовский район');
assert.equal(data.layers.length,7);
for(const layer of data.layers)for(const p of [layer.preview,layer.source,layer.thumb])assert(fs.existsSync(path.join(root,p)),p);
assert.equal(data.layers.find(x=>x.id==='srtm').scalar,null);
assert.equal(data.layers.find(x=>x.id==='umbra').coverage,0);
assert(!app.includes('Чекмагуш'));assert(!html.includes('Чекмагуш'));
const ui=new Map();
function make(){return {children:[],classList:{toggle(){},add(){},remove(){}},style:{},setAttribute(){},append(...a){this.children.push(...a)},replaceChildren(){this.children=[]},removeAttribute(){},addEventListener(){}}}
const document={getElementById(id){if(!ui.has(id))ui.set(id,make());return ui.get(id)},querySelectorAll(){return []},createElement(){return make()}};
const active=new Set();
const mockMap={hasLayer:l=>active.has(l),removeLayer:l=>active.delete(l),attributionControl:{addAttribution(){}}};
function layer(data,options){return {data,options,addTo(m){active.add(this);return this},on(){},setOpacity(v){this.opacity=v},bringToFront(){}}}
const L={geoJSON:layer,imageOverlay:layer};
const ctx=vm.createContext({document,window:{},console,L,mockMap,raw,data,confirm:()=>true,localStorage:{setItem(){}},setTimeout:()=>0,clearTimeout(){},fetch:async url=>({ok:true,json:async()=>raw[url.match(/([a-z]+)\.geojson$/)[1]]})});
vm.runInContext(app.replace(/\binit\(\);\s*$/,''),ctx);
vm.runInContext('map=mockMap;items=data.layers.map(x=>({...x,active:false}));',ctx);
(async()=>{
 await vm.runInContext('loadSources()',ctx);
 assert.equal(active.size,3);
 for(const id of ['points','lines','polygons','geology']){
  vm.runInContext('setSource('+JSON.stringify(id)+',false,false)',ctx);
  assert(!vm.runInContext(id==='geology'?'geologyItem().active':'map.hasLayer(sourceGroups['+JSON.stringify(id)+'])',ctx));
  vm.runInContext('setSource('+JSON.stringify(id)+',true,false)',ctx);
  assert(vm.runInContext(id==='geology'?'geologyItem().active':'map.hasLayer(sourceGroups['+JSON.stringify(id)+'])',ctx));
 }
 assert.equal(active.size,4);
 vm.runInContext('setSourceOpacity("geology",35)',ctx);
 assert.equal(vm.runInContext('geologyItem().opacity',ctx),35);
 assert.equal(vm.runInContext('geologyItem().overlay.opacity',ctx),.35);
 vm.runInContext('rebuildSources()',ctx);assert.equal(active.size,4);
 vm.runInContext("drawFeatures=[{id:'manual'}];vectorLayers.set('manual',{});clearVectors();",ctx);
 assert.equal(vm.runInContext('vectorLayers.size',ctx),0);
 assert.equal(vm.runInContext('drawFeatures.length',ctx),0);
 assert.equal(active.size,4);
 // Raster catalog can also toggle geology, synchronizing original source controls.
 vm.runInContext('toggleLayer(geologyItem(),false,false)',ctx);
 assert.equal(vm.runInContext('sourceDef("geology").on',ctx),false);
 console.log('OK: 7 rasters, 49 source vectors, geologic raster toggles, independent vectors, opacity, local assets.');
})().catch(err=>{console.error(err);process.exitCode=1;});
