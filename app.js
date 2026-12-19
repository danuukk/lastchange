'use strict';
const $=id=>document.getElementById(id);
const fmt=(n,d=0)=>Number(n).toLocaleString('ru-RU',{maximumFractionDigits:d,minimumFractionDigits:d});
const el=(tag,cls,txt)=>{const a=document.createElement(tag);if(cls)a.className=cls;if(txt!==undefined)a.textContent=txt;return a;};
let map,districtLayer,districtBounds,meta,items=[],selected=null,mode='map',baseLayer,settlementLayer,heatLayer,gridLayer;
let places=[],drawing='pan',draft=[],draftLayer=null,featureSerial=1,selectedFeature=null,drawFeatures=[],labels=false,symbols=false,gridOn=false;
const palette={A:{name:'Лес',fill:'#53875f',stroke:'#1f583d'},B:{name:'Луг',fill:'#adc76e',stroke:'#63863e'},C:{name:'Водоём',fill:'#4299d5',stroke:'#166aaf'},D:{name:'Пашня',fill:'#d6a86f',stroke:'#a66e30'},X:{name:'Полигон',fill:'#7790a9',stroke:'#485e76'}};
// Пользовательская цветная геология и три независимых исходных векторных слоя.
const sourceDefs=[
 {id:'geology',title:'Геология',desc:'Исходная цветная карта',raster:true,on:true,opacity:92},
 {id:'points',title:'Исходные точки',desc:'Административные центры',pane:'sourcePoints',on:true,opacity:100},
 {id:'lines',title:'Исходные линии',desc:'Реки и ручьи (фрагменты русел)',pane:'sourceLines',on:true,opacity:100},
 {id:'polygons',title:'Исходные полигоны',desc:'Границы поселений',pane:'sourcePolygons',on:false,opacity:75}
];
const sourceData={},sourceGroups={};
function sourceDef(id){return sourceDefs.find(s=>s.id===id);}
function geologyItem(){return items.find(i=>i.id==='geology');}
function sourceAvailable(def){return def.raster?!!geologyItem():!!sourceGroups[def.id];}
function sourcePopup(f,def){
 const p=f.properties,box=el('div','source-popup');
 box.append(el('strong','',p.name),el('p','',p.kind));
 if(p.area_km2!=null)box.append(el('p','','Площадь: '+fmt(p.area_km2,2)+' км²'));
 const a=el('a','','Объект OpenStreetMap');a.href='https://www.openstreetmap.org/'+p.osm_type+'/'+p.osm_id;a.target='_blank';a.rel='noopener';box.append(a);return box;
}
function sourceStyle(def,f){
 const alpha=def.opacity/100,p=f.properties;
 if(def.id==='polygons')return {pane:def.pane,color:'#7554a7',weight:2,opacity:alpha,fillColor:p.color,fillOpacity:alpha*.15,dashArray:symbols?'7 4':null};
 if(def.id==='lines')return {pane:def.pane,color:'#237cc9',weight:p.kind==='Река'?3:2,opacity:alpha,dashArray:symbols?'8 5':null};
 return {pane:def.pane,radius:p.name==='Мелеуз'?7:5,color:'#623c16',weight:1.5,opacity:alpha,fillColor:'#ffb45c',fillOpacity:alpha};
}
function buildSource(def){
 const g=L.geoJSON(sourceData[def.id],{
  pane:def.pane,style:f=>sourceStyle(def,f),
  pointToLayer:(f,ll)=> symbols?L.marker(ll,{pane:def.pane,bubblingMouseEvents:true,opacity:def.opacity/100,icon:L.divIcon({className:'source-star',html:'★',iconSize:[24,24],iconAnchor:[12,12]})}):L.circleMarker(ll,sourceStyle(def,f)),
  onEachFeature:(f,l)=>{
   const label=el('span','',f.properties.name);
   l.bindTooltip(label,{permanent:labels&&def.id==='points',direction:def.id==='points'?'right':'center',className:'source-label',offset:def.id==='points'?[7,0]:[0,0]});
   l.on('click',e=>{if(drawing==='pan')L.popup({maxWidth:270}).setLatLng(e.latlng||l.getLatLng()).setContent(sourcePopup(f,def)).openOn(map);});
  }
 });
 sourceGroups[def.id]=g;if(def.on)g.addTo(map);
}
function rebuildSources(){
 for(const def of sourceDefs.filter(d=>!d.raster)){if(sourceGroups[def.id])map.removeLayer(sourceGroups[def.id]);if(sourceData[def.id])buildSource(def);}
}
function setSource(id,on,render=true){
 const d=sourceDef(id);if(!d||!sourceAvailable(d))return;
 if(d.raster){const item=geologyItem();toggleLayer(item,on,false);d.on=item.active;if(render){if(d.on)selectItem(item);else{renderLayers();refreshInspector();renderLegend();}}}
 else{d.on=on;const g=sourceGroups[id];if(on&&!map.hasLayer(g))g.addTo(map);if(!on&&map.hasLayer(g))map.removeLayer(g);}
 if(render){renderSources();renderSourceLegend();}
}
function setSourceOpacity(id,val){
 const d=sourceDef(id);if(!d)return;d.opacity=Math.max(0,Math.min(100,+val));
 if(d.raster){const item=geologyItem();if(item){setOpacity(item,d.opacity);if(selected===item)refreshInspector();}}
 else if(sourceGroups[id]){map.removeLayer(sourceGroups[id]);buildSource(d);}
}
function renderSources(){
 const list=$('sourceLayers');list.replaceChildren();
 for(const def of sourceDefs){
  const n=def.raster?(geologyItem()?1:0):sourceData[def.id]?.features.length||0;
  const row=el('div','source-row'+(def.on&&n?' on':''));
  const check=el('input');check.type='checkbox';check.checked=def.on&&!!n;check.disabled=!n;check.setAttribute('aria-label','Показать '+def.title.toLowerCase());check.onchange=()=>setSource(def.id,check.checked);
  const title=el('span');title.append(el('strong','',def.title),el('small','',n?def.desc+(def.raster?'':' · '+n):def.desc+' · нет данных'));
  const label=el('label');label.append(check,el('i','source-key '+def.id+'-key'),title);row.append(label);
  if(n){const download=el('a','',def.raster?'GeoTIFF':'GeoJSON');download.href=def.raster?geologyItem().source:'assets/data/'+def.id+'.geojson';download.download=def.raster?geologyItem().file:def.id+'.geojson';download.title='Скачать '+def.title.toLowerCase();row.append(download);}
  list.append(row);
 }
 document.querySelectorAll('[data-source]').forEach(b=>{const d=sourceDef(b.dataset.source);b.disabled=!sourceAvailable(d);setPressed(b,d.on&&sourceAvailable(d));});
 setPressed($('geologyNav'),sourceDef('geology').on&&!!geologyItem());$('geologyNav').disabled=!geologyItem();
 $('sourceCount').textContent=sourceDefs.filter(d=>d.on&&sourceAvailable(d)).length+' / '+sourceDefs.length;
 $('geologyOpacity').disabled=!geologyItem();
}
function legendSourceRow(root,key,label,color){
 const r=el('div','legend-row');const i=el('i','source-key '+key);if(color)i.style.background=color;r.append(i,el('span','',label));root.append(r);
}
function renderSourceLegend(){
 const root=$('sourceLegend');root.replaceChildren();
 const geology=geologyItem();
 if(geology&&geology.active){
  root.append(el('div','legend-subtitle','Геология — исходная карта'));
  const image=el('img','geo-legend-image');image.src=geology.thumb;image.alt='Цвета исходной геологической карты';root.append(image,el('small','','Цвета и геологические индексы из GeoTIFF; отдельная легенда не приложена.'));
 }
 if(sourceDefs.slice(1).some(d=>d.on&&sourceGroups[d.id])){
  root.append(el('div','legend-subtitle','Исходные векторы'));
  if(sourceDef('points').on&&sourceGroups.points)legendSourceRow(root,'points-key','Центры поселений');
  if(sourceDef('lines').on&&sourceGroups.lines)legendSourceRow(root,'lines-key','Реки и ручьи');
  if(sourceDef('polygons').on&&sourceGroups.polygons)legendSourceRow(root,'polygons-key','Границы поселений');
 }
}
async function loadSources(){
 const geol=geologyItem();if(geol)toggleLayer(geol,true,false);
 await Promise.all(sourceDefs.filter(d=>!d.raster).map(async def=>{
  try{const r=await fetch('assets/data/'+def.id+'.geojson');if(!r.ok)throw Error(r.status);const data=await r.json();if(data.type!=='FeatureCollection'||!data.features.length)throw Error('Нет объектов');sourceData[def.id]=data;buildSource(def);}
  catch(e){def.on=false;console.warn('Исходный слой '+def.id,e);}
 }));
 map.attributionControl.addAttribution('SAR: <a href="https://registry.opendata.aws/umbra-open-data/" target="_blank" rel="noopener">© Umbra, CC BY 4.0</a>');
 renderSources();renderSourceLegend();
}

let toastTimer;
function toast(message){$('toast').textContent=message;$('toast').hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').hidden=true,3600);}
function setPressed(button,active){button.setAttribute('aria-pressed',String(active));button.classList.toggle('active',active);}
// Учитываем плавающие панели, чтобы район не находился под меню.
function fitBounds(bounds,opts={}){
 if(!bounds)return;
 const wide=window.innerWidth>900;
 if(!wide)setPanel(false);
 const visible=!$('sidebar').classList.contains('collapsed');
 const left=wide&&visible?$('sidebar').offsetWidth+75:35;
 const top=Math.max(40,document.querySelector('.map-top').getBoundingClientRect().bottom+12);
 map.fitBounds(bounds,{paddingTopLeft:[left,top],paddingBottomRight:[35,75],maxZoom:16,animate:true,...opts});
}
function fitDistrict(){fitBounds(districtBounds);$('locationTitle').textContent='Мелеузовский район';$('locationSub').textContent='Республика Башкортостан';}
function viewItem(item){if(!item)return; if(!item.active)toggleLayer(item,true);fitBounds(item.bounds,{maxZoom:17});$('locationTitle').textContent=item.title;$('locationSub').textContent=item.region+(item.coverage===0?' · вне границы района':' · область покрытия');selectItem(item);}
function createBases(){
 return {
  map:L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'}),
  satellite:L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',{maxZoom:19,attribution:'Tiles © Esri — Maxar, Earthstar Geographics, GIS community'}),
  elevation:L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png',{maxZoom:17,maxNativeZoom:15,attribution:'© OpenStreetMap, <a href="https://opentopomap.org">OpenTopoMap</a> (CC-BY-SA)'}),
 };
}
let bases;
function setBase(key){
 const want=bases[key]||bases.map;if(baseLayer===want)return;
 if(baseLayer)map.removeLayer(baseLayer);baseLayer=want;baseLayer.addTo(map);
 let errors=0;
 want.off('tileerror').on('tileerror',()=>{if(++errors===4){toast('Фоновая подложка недоступна. Геоданные и границы остаются доступными.');}});
}
function switchMode(next){
 mode=next;document.querySelectorAll('.mode').forEach(b=>b.classList.toggle('active',b.dataset.mode===next));
 if(heatLayer&&map.hasLayer(heatLayer))map.removeLayer(heatLayer);
 if(next==='satellite'){setBase('satellite');const satellite=items.find(a=>a.id==='sentinel');if(satellite){toggleLayer(satellite,true);selectItem(satellite);}}
 else if(next==='elevation'){
  setBase('elevation');const terrain=items.find(a=>a.id==='srtm');if(terrain){toggleLayer(terrain,true);selectItem(terrain);toast('Рельеф SRTM: готовая цветовая визуализация, без числовых значений высот.');}
 }else if(next==='heat'){
  setBase('map');updateHeat();
 }else setBase('map');
 renderLegend();
}
function updateHeat(){
 if(heatLayer&&map.hasLayer(heatLayer))map.removeLayer(heatLayer);
 if(mode!=='heat')return;
 const pointFeatures=drawFeatures.filter(f=>f.geometry.type==='Point');
 const vals=pointFeatures.length?pointFeatures.map(f=>[f.geometry.coordinates[1],f.geometry.coordinates[0],1]):places.map(p=>[p.lat,p.lng,1]);
 if(vals.length&&typeof L.heatLayer==='function'){
  heatLayer=L.heatLayer(vals,{radius:30,blur:22,maxZoom:12,gradient:{.2:'#2654db',.4:'#0db8e6',.6:'#3fbc57',.8:'#f5d147',1:'#e54836'}}).addTo(map);
  toast(pointFeatures.length?'Тепловая карта нарисованных точек':'Плотность центров поселений OSM (не температура).');
 }else toast('Добавьте точку, чтобы построить карту плотности.');
}
function checkDistrictCoverage(item){return item.coverage>0?fmt(item.coverage,1)+' км² в районе':item.coverage===0?'Вне района · '+item.region:item.region;}
function buildOverlay(item){
 if(item.overlay)return item.overlay;
 item.overlay=L.imageOverlay(item.preview,item.bounds,{opacity:item.opacity/100,pane:'raster',interactive:false,crossOrigin:false,alt:item.title});
 item.overlay.on('error',()=>toast('Не удалось загрузить '+item.file));
 return item.overlay;
}
function toggleLayer(item,on,render=true){
 item.active=on;
 try{
  if(on){const overlay=buildOverlay(item);if(!map.hasLayer(overlay))overlay.addTo(map);overlay.setOpacity?.(item.opacity/100);}
  else if(item.overlay&&map.hasLayer(item.overlay))map.removeLayer(item.overlay);
 }catch(e){item.active=false;toast('Ошибка загрузки слоя: '+e.message);}
 if(item.id==='geology')sourceDef('geology').on=item.active;
 if(render){renderLayers();refreshInspector();renderLegend();renderSources();renderSourceLegend();}
}
function selectItem(item){selected=item;renderLayers();refreshInspector();renderLegend();if(item&&item.active&&item.overlay?.bringToFront)item.overlay.bringToFront();}
function setOpacity(item,val){item.opacity=+val;if(item.overlay)item.overlay.setOpacity?.(val/100);if(item.id==='geology'){sourceDef('geology').opacity=+val;$('geologyOpacity').value=+val;$('geologyOpacityVal').textContent=val+'%';}}
function renderLayers(){
 const list=$('layers');list.replaceChildren();
 items.forEach(item=>{
  const card=el('div','layer'+(item.active?' active':'')+(selected===item?' selected':''));card.tabIndex=0;card.setAttribute('role','group');card.setAttribute('aria-label',item.title);
  const c=el('input','layer-check');c.type='checkbox';c.checked=item.active;c.setAttribute('aria-label','Показать '+item.title);
  c.onclick=e=>e.stopPropagation();c.onchange=()=>{toggleLayer(item,c.checked);if(c.checked)selectItem(item);};
  card.append(c);
  if(item.thumb){const im=el('img','thumb');im.src=item.thumb;im.alt='';card.append(im);}
  else{const im=el('div','thumb','TIF');im.style.cssText='font-size:11px;display:grid;place-items:center;color:#558368;font-weight:bold';card.append(im);}
  const l=el('div','layer-text');l.append(el('div','layer-title',item.title),el('div','layer-note'+(item.coverage===0?' outside':''),checkDistrictCoverage(item)));l.title=item.file+' • '+item.region;card.append(l);
  const zoom=el('button','layer-fit','⌖');zoom.title='Перейти к области снимка';zoom.setAttribute('aria-label','Перейти к '+item.title);zoom.onclick=e=>{e.stopPropagation();viewItem(item);};card.append(zoom);
  // Нажатие на строку выбирает или отключает слой, как в шаблоне №6.
  const activate=()=>{toggleLayer(item,!item.active);selectItem(item);};
  card.onclick=activate;card.onkeydown=e=>{if(e.target===card&&(e.key==='Enter'||e.key===' ')){e.preventDefault();activate();}};list.append(card);
 });
 $('layerCount').textContent=items.filter(a=>a.active).length+' / '+items.length;
}
function refreshInspector(){
 const item=selected,slider=$('opacity'),dl=$('downloadSelected');
 if(!item){
  $('selectedFile').textContent='Выберите слой';$('rasterDetails').textContent='Сведения о выбранном снимке';slider.disabled=true;$('goSelected').disabled=true;dl.classList.add('disabled');dl.removeAttribute('href');return;
 }
 $('selectedFile').textContent=item.file;
 let text=(item.size?item.size.join(' × ')+' px · ':'')+(item.bands?item.bands+' кан. · ':'')+item.region;
 if(item.coverage!==undefined)text+=' · покрытие района: '+fmt(item.coverage,2)+' км²';
 $('rasterDetails').textContent=text+(item.description?' · '+item.description:'');
 $('opacityValue').textContent=item.opacity+'%';slider.disabled=false;slider.value=item.opacity;$('goSelected').disabled=false;
 dl.classList.toggle('disabled',!item.source);dl.setAttribute('aria-disabled',String(!item.source));if(item.source){dl.href=item.source;dl.download=item.file;}else dl.removeAttribute('href');
}
function renderLegend(){
 const root=$('rasterLegend');root.replaceChildren();
 if(mode==='heat'){
  $('legendRasterTitle').textContent='Плотность точек';
  root.append(el('div','gradient heat'));const labels=el('div','gradient-labels');labels.append(el('span','', 'Низкая'),el('span','','Высокая'));root.append(labels,el('small','',drawFeatures.some(f=>f.geometry.type==='Point')?'Нарисованные точки':'Центры поселений OSM · не температура'));return;
 }
 let item=selected&&selected.active?selected:items.find(a=>a.active);
 $('legendRasterTitle').textContent=item?item.title:'Тематические слои';
 if(!item){root.append(el('small','','Нет включённых растров.'));return;}
 if(['geology','elevation_rgb','ndvi'].includes(item.kind)){
  const desc={geology:'Цвета и индексы исходного растра.',elevation_rgb:'Цветовая шкала исходного растра. Высоты в метрах не записаны.',ndvi:'Цветовой композит. Числовые значения NDVI не записаны.'}[item.kind];
  root.append(el('small','',desc));
  if(item.kind!=='geology'&&item.thumb){const im=el('img','geo-legend-image');im.src=item.thumb;im.alt=item.title;root.append(im);}
  return;
 }
 if(item.kind==='elevation'||item.kind==='sar'){
  root.append(el('div','gradient '+item.kind));
  const l=el('div','gradient-labels');
  if(item.kind==='elevation'&&item.stats)l.append(el('span','',item.stats.min+' м'),el('span','',item.stats.max+' м'));
  else if(item.kind==='sar')l.append(el('span','','Низкая'),el('span','','Высокая'));
  else l.append(el('span','','Слабая'),el('span','','Выраженная'));
  root.append(l);
  root.append(el('small','',item.kind==='elevation'?'Абсолютная высота':item.kind==='sar'?'Яркость радиолокационного изображения':'Цветовой композит; значения NDVI не заданы'));
 }else{root.append(el('small','','RGB-композит · цветовое изображение'));if(item.thumb){const im=el('img');im.src=item.thumb;im.alt='Фрагмент снимка';im.style='max-width:100%;height:34px;object-fit:cover;border-radius:4px;display:block;margin-top:5px';root.append(im);}}
}
function sagaOpen(){
 const root=$('sagaList');root.replaceChildren();
 items.forEach(item=>{
  const row=el('div','saga-row');row.dataset.id=item.id;
  const la=el('label');const c=el('input','saga-check');c.type='checkbox';c.checked=item.active;
  const desc=el('div');desc.append(el('b','',item.title),el('small','',checkDistrictCoverage(item)));la.append(c,desc);
  const r=el('div','saga-range'),range=el('input');range.type='range';range.min='0';range.max='100';range.value=item.opacity;range.setAttribute('aria-label','Прозрачность '+item.title);
  const v=el('output','',item.opacity+'%');range.oninput=()=>v.textContent=range.value+'%';r.append(range,v);row.append(la,r);root.append(row);
 });
 for(const def of sourceDefs){
  if(def.raster||!sourceGroups[def.id])continue;
  const row=el('div','saga-row');row.dataset.sourceId=def.id;
  const la=el('label'),c=el('input','saga-check');c.type='checkbox';c.checked=def.on;
  const desc=el('div');desc.append(el('b','',def.title),el('small','',def.desc));la.append(c,desc);
  const range=el('input');range.type='range';range.min='0';range.max='100';range.value=def.opacity;range.setAttribute('aria-label','Прозрачность '+def.title);
  const v=el('output','',def.opacity+'%');range.oninput=()=>v.textContent=range.value+'%';
  const r=el('div','saga-range');r.append(range,v);row.append(la,r);root.append(row);
 }
 $('sagaDialog').showModal();
}
function sagaApply(){
 const active=[];
 $('sagaList').querySelectorAll('.saga-row').forEach(row=>{
  if(row.dataset.sourceId){setSourceOpacity(row.dataset.sourceId,row.querySelector('input[type=range]').value);setSource(row.dataset.sourceId,row.querySelector('input[type=checkbox]').checked,false);return;}
  const item=items.find(a=>a.id===row.dataset.id);if(!item)return;const use=row.querySelector('input[type=checkbox]').checked;
  setOpacity(item,+row.querySelector('input[type=range]').value);toggleLayer(item,use,false);if(use)active.push(item);
 });
 renderSources();renderSourceLegend();
 if(active.length)selectItem(active[active.length-1]);else{renderLayers();refreshInspector();renderLegend();}
 $('sagaDialog').close();
 if(active.length===1){viewItem(active[0]);}else if(active.length>1){const local=active.find(a=>a.coverage>0);if(local){fitDistrict();selectItem(local);}toast('Добавлено слоёв: '+active.length+'. Для каждого доступен переход к области покрытия.');}
}
function clearRaster(){items.forEach(a=>toggleLayer(a,false,false));renderLayers();refreshInspector();renderLegend();renderSources();renderSourceLegend();toast('Все растровые слои выключены.');}
function updateScale(){const size=map.getSize();const mid=L.point(size.x/2,size.y/2);const dist=map.distance(map.containerPointToLatLng(mid),map.containerPointToLatLng(mid.add(L.point(100,0))));const n=dist/(100*0.0254/96);$('mapScale').textContent='1 : '+fmt(Math.round(n/Math.max(1,Math.pow(10,Math.floor(Math.log10(n))-2)))*Math.max(1,Math.pow(10,Math.floor(Math.log10(n))-2)));}
function updateGrid(){
 if(gridLayer)map.removeLayer(gridLayer);if(!gridOn)return;
 const b=map.getBounds(),z=map.getZoom(),step=z>=16?.005:z>=14?.01:z>=12?.025:z>=10?.1:z>=8?.5:z>=5?2:10;
 gridLayer=L.layerGroup().addTo(map);
 const cl={pane:'grid',color:'#46685e',weight:1,opacity:.55,dashArray:'4 4',interactive:false};
 for(let lat=Math.ceil(b.getSouth()/step)*step;lat<b.getNorth()&&lat<=84;lat+=step)if(lat>=-84)L.polyline([[lat,b.getWest()],[lat,b.getEast()]],cl).addTo(gridLayer);
 for(let lng=Math.ceil(b.getWest()/step)*step;lng<b.getEast();lng+=step)L.polyline([[b.getSouth(),lng],[b.getNorth(),lng]],cl).addTo(gridLayer);
}
function getStyle(){return {category:$('polygonClass').value,fillColor:$('fillColor').value,color:$('strokeColor').value,fillOpacity:+$('fillOpacity').value/100,weight:+$('strokeWidth').value};}
function updatePaletteUI(style){$('polygonClass').value=style.category||'X';$('fillColor').value=style.fillColor||'#53875f';$('strokeColor').value=style.color||'#1f583d';$('fillOpacity').value=Math.round((style.fillOpacity??.4)*100);$('strokeWidth').value=style.weight||2;paletteReadout();}
function paletteReadout(){$('fillOpacityVal').textContent=$('fillOpacity').value+'%';$('strokeWidthVal').textContent=$('strokeWidth').value+' px';}
function applyStyle(){paletteReadout();const f=selectedFeature;if(f&&f.geometry.type==='Polygon'){Object.assign(f.properties,getStyle());refreshFeature(f);saveVectors();}}
function assignCategory(){const pick=palette[$('polygonClass').value]||palette.X;$('fillColor').value=pick.fill;$('strokeColor').value=pick.stroke;applyStyle();}
function drawingMode(next){
 drawing=next;draft=[];clearDraft();
 ['pan','point','line','polygon'].forEach(id=>$(id+'Tool').classList.toggle('active',id===next));
 $('finishTool').hidden=next!=='line'&&next!=='polygon';$('cancelTool').hidden=next==='pan';
 $('drawHint').hidden=next==='pan';
 $('drawHint').textContent={point:'Нажмите на карту, чтобы поставить точку.',line:'Нажимайте на карту для вершин линии. Затем нажмите «Готово».',polygon:'Отметьте не менее трёх вершин полигона. Затем нажмите «Готово».'}[next]||'';
 map.getContainer().classList.toggle('map-drawing',next!=='pan');
 if(next==='pan')map.doubleClickZoom.enable();else map.doubleClickZoom.disable();
}
function clearDraft(){if(draftLayer){map.removeLayer(draftLayer);draftLayer=null;}}
function updateDraft(here){
 clearDraft();if(!draft.length)return;
 const arr=here?[...draft,here]:draft;
 draftLayer=L.layerGroup().addTo(map);
 const style={color:'#2d7553',weight:2,fillColor:'#65aa79',fillOpacity:.18,dashArray:'5 4',pane:'draw',interactive:false};
 if(arr.length>1)(drawing==='polygon'&&arr.length>2?L.polygon(arr,style):L.polyline(arr,style)).addTo(draftLayer);
 draft.forEach(p=>L.circleMarker(p,{radius:4,color:'#316f4f',fillColor:'#fff',fillOpacity:1,weight:2,pane:'draw',interactive:false}).addTo(draftLayer));
}
function uid(){return 'f'+Date.now().toString(36)+Math.random().toString(36).slice(2,7);}
function newFeature(type,coordinates){
 const sty=getStyle(),typelabel={Point:'Точка',LineString:'Линия',Polygon:'Полигон'}[type];
 const f={type:'Feature',id:uid(),geometry:{type,coordinates},properties:{name:typelabel+' '+featureSerial++,category:sty.category,fillColor:sty.fillColor,color:sty.color,fillOpacity:sty.fillOpacity,weight:sty.weight}};
 drawFeatures.push(f);refreshFeature(f);saveVectors();renderFeatures();updateHeat();return f;
}
function finishDraw(){
 if(drawing==='line'&&draft.length>=2){newFeature('LineString',draft.map(p=>[p.lng,p.lat]));toast('Линия добавлена.');drawingMode('pan');}
 else if(drawing==='polygon'&&draft.length>=3){const points=draft.map(p=>[p.lng,p.lat]);points.push(points[0]);newFeature('Polygon',[points]);toast('Полигон добавлен.');drawingMode('pan');}
 else toast(drawing==='polygon'?'Нужно не менее трёх вершин.':'Нужно не менее двух точек.');
}
function polygonArea(ring){
 let s=0;const r=Math.PI/180,R=6371008.8;
 for(let i=0;i<ring.length-1;i++){const a=ring[i],b=ring[i+1];let dl=(b[0]-a[0])*r;if(dl>Math.PI)dl-=2*Math.PI;if(dl<-Math.PI)dl+=2*Math.PI;s+=dl*(2+Math.sin(a[1]*r)+Math.sin(b[1]*r));}
 return Math.abs(s)*R*R/2;
}
function featureMeasure(f){
 if(f.geometry.type==='Point'){const [x,y]=f.geometry.coordinates;return fmt(y,5)+'°, '+fmt(x,5)+'°';}
 if(f.geometry.type==='LineString'){let meters=0;for(let i=1;i<f.geometry.coordinates.length;i++){const a=f.geometry.coordinates[i-1],b=f.geometry.coordinates[i];meters+=map.distance([a[1],a[0]],[b[1],b[0]]);}return fmt(meters/1000,2)+' км';}
 if(f.geometry.type==='Polygon'){return fmt(polygonArea(f.geometry.coordinates[0])/1e6,3)+' км²';}
 return '';
}
const vectorLayers=new Map();
function makePopup(f){
 const div=el('div');div.style='min-width:170px';div.append(el('strong','',f.properties.name||'Объект'));
 const m=el('p','',featureMeasure(f));m.style='margin:5px 0;color:#526b60;font-size:12px';div.append(m);
 const label=el('label','','Название');label.style='font-size:12px;display:block';
 const i=el('input');i.value=f.properties.name||'';i.style='display:block;width:100%;padding:5px;border:1px solid #cddacf;border-radius:5px;margin:4px 0';label.append(i);div.append(label);
 const buttons=el('div');buttons.style='display:flex;gap:6px;margin-top:7px';
 const save=el('button','secondary','Сохранить');save.onclick=()=>{f.properties.name=i.value.trim()||'Объект';refreshFeature(f);renderFeatures();saveVectors();map.closePopup();};
 const del=el('button','secondary','Удалить');del.onclick=()=>removeFeature(f);
 buttons.append(save,del);div.append(buttons);return div;
}
function refreshFeature(f){
 const old=vectorLayers.get(f.id);if(old&&map.hasLayer(old))map.removeLayer(old);
 const p=f.properties,g=f.geometry;let l;
 if(g.type==='Point'){
  const pos=[g.coordinates[1],g.coordinates[0]];
  if(symbols){l=L.marker(pos,{icon:L.divIcon({className:'draw-symbol',html:'<span class="symbol-star">★</span>',iconSize:[26,26],iconAnchor:[13,13]}),pane:'draw'});}
  else l=L.circleMarker(pos,{radius:6,pane:'draw',color:'#1e6949',fillColor:p.fillColor||'#3b8c5c',fillOpacity:1,weight:2});
 }else l=(g.type==='LineString'?L.polyline(g.coordinates.map(p=>[p[1],p[0]]),{pane:'draw',color:p.color||'#286c4e',weight:Math.max(2,p.weight||2),dashArray:symbols?'8 5':null}):L.polygon(g.coordinates.map(r=>r.map(p=>[p[1],p[0]])),{pane:'draw',color:p.color||'#1b5b40',fillColor:p.fillColor||'#53875f',weight:p.weight||2,fillOpacity:p.fillOpacity??.4}));
 l.addTo(map);vectorLayers.set(f.id,l);
 l.bindPopup(()=>makePopup(f));l.on('click',()=>{selectedFeature=f;if(g.type==='Polygon'){updatePaletteUI(p);$('paletteDetails').open=true;}});
 if(labels){const txt=document.createElement('span');txt.textContent=p.name||'Объект';l.bindTooltip(txt,{permanent:true,direction:'center',className:'draw-label'});}
}
function removeFeature(f){const layer=vectorLayers.get(f.id);if(layer)map.removeLayer(layer);vectorLayers.delete(f.id);drawFeatures=drawFeatures.filter(a=>a.id!==f.id);if(selectedFeature===f)selectedFeature=null;saveVectors();renderFeatures();updateHeat();}
function renderFeatures(){
 const root=$('features');root.replaceChildren();$('featureCount').textContent=drawFeatures.length;
 if(!drawFeatures.length){root.append(el('p','muted','Добавьте точку, линию или полигон на карте.'));return;}
 for(const f of drawFeatures){
  const row=el('div','feature-row');const name=el('b','',f.properties.name||'Объект');name.title=name.textContent;row.append(name);
  const m=el('span','',featureMeasure(f));m.style='font-size:11px;color:var(--muted)';row.append(m);
  const fit=el('button','','⌖');fit.title='Показать объект';fit.onclick=()=>{const l=vectorLayers.get(f.id);if(l.getBounds)fitBounds(l.getBounds());else map.setView(l.getLatLng(),Math.max(13,map.getZoom()));l.openPopup();};
  const del=el('button','','×');del.title='Удалить';del.onclick=()=>removeFeature(f);row.append(fit,del);root.append(row);
 }
}
function saveVectors(){try{localStorage.setItem('meleuz-map-v1',JSON.stringify(drawFeatures));}catch(e){console.warn(e);}}
function clearVectors(){if(!drawFeatures.length){toast('Нет нарисованных объектов.');return;}if(!confirm('Удалить все нарисованные объекты?'))return;for(const layer of vectorLayers.values())map.removeLayer(layer);vectorLayers.clear();drawFeatures=[];selectedFeature=null;saveVectors();renderFeatures();updateHeat();toast('Объекты удалены.');}
function downloadVectors(){const b=new Blob([JSON.stringify({type:'FeatureCollection',features:drawFeatures},null,2)],{type:'application/geo+json'});const url=URL.createObjectURL(b);const a=el('a');a.href=url;a.download='meleuz_objects.geojson';a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);}
function validCoords(v){return Array.isArray(v)&&v.length>=2&&v.length<=3&&v.slice(0,2).every(Number.isFinite)&&Math.abs(v[0])<=180&&Math.abs(v[1])<=90;}
function sanitizeFeature(f){
 const g=f.geometry;if(!g||!['Point','LineString','Polygon'].includes(g.type))return null;
 const ok=g.type==='Point'?validCoords(g.coordinates):g.type==='LineString'?Array.isArray(g.coordinates)&&g.coordinates.length>=2&&g.coordinates.every(validCoords):Array.isArray(g.coordinates)&&g.coordinates.length&&g.coordinates.every(r=>Array.isArray(r)&&r.length>=4&&r.every(validCoords));
 if(!ok)return null;
 const p=f.properties||{},s=getStyle(),color=v=>typeof v==='string'&&/^#[a-f\d]{6}$/i.test(v)?v:null;
 return {type:'Feature',id:uid(),geometry:g,properties:{name:String(p.name||'Объект '+featureSerial++).slice(0,100),category:palette[p.category]?p.category:s.category,color:color(p.color)||s.color,fillColor:color(p.fillColor)||s.fillColor,weight:Math.min(10,Math.max(1,+p.weight||2)),fillOpacity:Math.min(1,Math.max(0,Number.isFinite(+p.fillOpacity)?+p.fillOpacity:.4))}};
}
async function importVectors(file){
 try{const json=JSON.parse(await file.text());const fs=json.type==='FeatureCollection'?json.features:json.type==='Feature'?[json]:[{type:'Feature',geometry:json,properties:{}}];let n=0;
 for(const f of fs){const clean=sanitizeFeature(f);if(clean){drawFeatures.push(clean);refreshFeature(clean);n++;}}saveVectors();renderFeatures();updateHeat();toast('Импортировано объектов: '+n);}
 catch(e){toast('Не удалось прочитать GeoJSON: '+e.message);}
}
let pixelCache=new Map();
async function loadScalar(item){if(pixelCache.has(item.id))return pixelCache.get(item.id);const im=new Image();im.src=item.scalar;await im.decode();const c=document.createElement('canvas');c.width=im.width;c.height=im.height;const ctx=c.getContext('2d',{willReadFrequently:true});ctx.drawImage(im,0,0);const v={width:c.width,height:c.height,ctx};pixelCache.set(item.id,v);return v;}
let lastPixel=0;
async function showPixel(latlng){
 $('coordinates').textContent='Широта '+fmt(latlng.lat,5)+'° · Долгота '+fmt(latlng.lng,5)+'°';
 const item=selected;if(!item||!item.active||!item.scalar||!L.latLngBounds(item.bounds).contains(latlng)){$('pixelValue').textContent='';return;}
 const now=performance.now();if(now-lastPixel<80)return;lastPixel=now;
 try{const v=await loadScalar(item);const b=item.mercatorBounds;const p=L.CRS.EPSG3857.project(latlng);const x=Math.min(v.width-1,Math.max(0,Math.floor((p.x-b[0])/(b[2]-b[0])*v.width)));const y=Math.min(v.height-1,Math.max(0,Math.floor((b[3]-p.y)/(b[3]-b[1])*v.height)));const d=v.ctx.getImageData(x,y,1,1).data;$('pixelValue').textContent=d[3]?'Высота '+(d[0]*256+d[1])+' м':'';}catch(e){$('pixelValue').textContent='';}
}
async function addGeoTiff(file){
 if(file.size>80*1024*1024)throw Error('Максимальный размер файла — 80 МБ.');
 $('uploadStatus').textContent='Чтение '+file.name+'…';
 const parse=typeof window.parseGeoraster==='function'?window.parseGeoraster:window.GeoRaster;
 if(typeof parse!=='function'||typeof window.GeoRasterLayer!=='function')throw Error('Модуль GeoTIFF не загрузился.');
 const georaster=await parse(await file.arrayBuffer());if(!georaster.projection)throw Error('В файле отсутствует система координат.');
 const pr=+georaster.projection;if(pr>=32601&&pr<=32660)proj4.defs('EPSG:'+pr,'+proj=utm +zone='+(pr-32600)+' +datum=WGS84 +units=m +no_defs');if(pr>=32701&&pr<=32760)proj4.defs('EPSG:'+pr,'+proj=utm +zone='+(pr-32700)+' +south +datum=WGS84 +units=m +no_defs');
 const to8=(v,i)=>{const lo=georaster.mins?.[i]??0,hi=georaster.maxs?.[i]??255;return Math.round(Math.max(0,Math.min(255,(v-lo)*255/Math.max(hi-lo,1))));};
 const overlay=new GeoRasterLayer({georaster,pane:'raster',opacity:.9,resolution:128,pixelValuesToColorFn:(values)=>{
  if(!values.length||values[0]===georaster.noDataValue||!Number.isFinite(values[0]))return null;
  if(values.length>=3){if(values.length===4&&values[3]===0)return null;return 'rgb('+values.slice(0,3).map((v,i)=>to8(v,i)).join(',')+')';}
  const x=to8(values[0],0);return 'rgb('+x+','+x+','+x+')';
 }});
 const b=overlay.getBounds();if(!b||!b.isValid())throw Error('Не удалось определить область покрытия.');
 const item={id:'upload'+uid(),title:file.name.replace(/\.tiff?$/i,''),description:'Загруженный GeoTIFF',file:file.name,kind:'rgb',size:[georaster.width,georaster.height],bands:georaster.numberOfRasters,crs:'EPSG:'+georaster.projection,opacity:90,bounds:[[b.getSouth(),b.getWest()],[b.getNorth(),b.getEast()]],overlay,source:URL.createObjectURL(file),region:b.intersects(districtBounds)?'Пересекает рамку района':'Вне района',active:false};
 items.push(item);toggleLayer(item,true);viewItem(item);$('uploadStatus').textContent='Загружен: '+file.name;toast('GeoTIFF добавлен.');
}
// Подстраиваем плавающие панели под высоту меню на разных экранах.
function syncLayout(){
 const header=document.querySelector('.topbar');
 const toolbar=document.querySelector('.map-top');
 document.documentElement.style.setProperty('--toolbar-top',Math.round(header.getBoundingClientRect().bottom+8)+'px');
 document.documentElement.style.setProperty('--toolbar-bottom',Math.round(toolbar.getBoundingClientRect().bottom+8)+'px');
}
function setPanel(open){
 $('sidebar').classList.toggle('collapsed',!open);
 $('panelToggle').setAttribute('aria-expanded',String(open));
}
function setHandlers(){
 $('homeBrand').onclick=fitDistrict;$('fitDistrict').onclick=fitDistrict;$('mapHome').onclick=fitDistrict;$('boundaryFit').onclick=fitDistrict;
 document.querySelectorAll('[data-source]').forEach(b=>b.onclick=()=>setSource(b.dataset.source,!sourceDef(b.dataset.source).on));
 $('geologyNav').onclick=()=>{const d=sourceDef('geology');setSource(d.id,!d.on);if(d.on)fitDistrict();};
 $('geologyOpacity').oninput=e=>setSourceOpacity('geology',e.target.value);
 $('districtToggle').onchange=e=>{if(e.target.checked)districtLayer.addTo(map);else map.removeLayer(districtLayer);};
 $('opacity').oninput=e=>{if(selected){setOpacity(selected,e.target.value);$('opacityValue').textContent=e.target.value+'%';}};
 $('goSelected').onclick=()=>viewItem(selected);$('gridFit').onclick=()=>selected?viewItem(selected):fitDistrict();$('clearLayers').onclick=clearRaster;
 $('sagaBtn').onclick=sagaOpen;$('sagaClose').onclick=()=>$('sagaDialog').close();$('sagaApply').onclick=sagaApply;
 $('sagaNone').onclick=()=>{clearRaster();sourceDefs.forEach(d=>setSource(d.id,false,false));renderSources();renderSourceLegend();$('sagaList').querySelectorAll('input[type=checkbox]').forEach(c=>c.checked=false);};
 $('aboutBtn').onclick=()=>$('aboutDialog').showModal();$('aboutClose').onclick=$('aboutOK').onclick=()=>$('aboutDialog').close();
 $('fullscreenBtn').onclick=async()=>{try{if(!document.fullscreenElement)await document.documentElement.requestFullscreen();else await document.exitFullscreen();}catch(e){toast('Полноэкранный режим недоступен.');}setTimeout(()=>map.invalidateSize(),150);};
 document.querySelectorAll('.mode').forEach(b=>b.onclick=()=>switchMode(b.dataset.mode));
 ['pan','point','line','polygon'].forEach(id=>$(id+'Tool').onclick=()=>drawingMode(id));
 $('finishTool').onclick=finishDraw;$('cancelTool').onclick=()=>drawingMode('pan');
 $('clearVectors').onclick=clearVectors;$('exportVectors').onclick=downloadVectors;
 $('labelsTool').onclick=()=>{labels=!labels;setPressed($('labelsTool'),labels);drawFeatures.forEach(refreshFeature);rebuildSources();};
 $('symbolsTool').onclick=()=>{symbols=!symbols;setPressed($('symbolsTool'),symbols);drawFeatures.forEach(refreshFeature);rebuildSources();};
 $('brightnessTool').onclick=()=>{let on=!map.getContainer().classList.contains('bright');map.getContainer().classList.toggle('bright',on);setPressed($('brightnessTool'),on);};
 $('contrastTool').onclick=()=>{let on=!map.getContainer().classList.contains('contrast');map.getContainer().classList.toggle('contrast',on);setPressed($('contrastTool'),on);};
 $('gridTool').onclick=()=>{gridOn=!gridOn;setPressed($('gridTool'),gridOn);updateGrid();};
 $('legendToggle').onclick=()=>{const open=!$('legendBody').hidden;$('legendBody').hidden=open;$('legendToggle').setAttribute('aria-expanded',String(!open));$('legendToggle').querySelector('span').textContent=open?'▸':'▾';};
 const togglePanel=()=>setPanel($('sidebar').classList.contains('collapsed'));
 $('panelToggle').onclick=togglePanel;$('sidebarClose').onclick=togglePanel;
 $('polygonClass').onchange=assignCategory;
 ['fillColor','strokeColor','fillOpacity','strokeWidth'].forEach(id=>$(id).oninput=applyStyle);
 $('resetPalette').onclick=()=>{updatePaletteUI({category:'A',fillColor:'#53875f',color:'#1f583d',fillOpacity:.4,weight:2});applyStyle();};
 $('fileInput').onchange=async e=>{for(const f of e.target.files){try{await addGeoTiff(f);}catch(err){$('uploadStatus').textContent=err.message;toast('Ошибка GeoTIFF: '+err.message);}}e.target.value='';};
 $('importVectors').onchange=e=>{if(e.target.files[0])importVectors(e.target.files[0]);e.target.value='';};
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&drawing!=='pan')drawingMode('pan');if(e.key==='Enter'&&(drawing==='line'||drawing==='polygon')&&!['INPUT','SELECT','TEXTAREA'].includes(document.activeElement.tagName))finishDraw();});
 window.addEventListener('resize',()=>{syncLayout();setTimeout(()=>map.invalidateSize(),100);});
 if(typeof ResizeObserver==='function'){const observer=new ResizeObserver(syncLayout);observer.observe(document.querySelector('.topbar'));observer.observe(document.querySelector('.map-top'));}
 map.on('click',e=>{
  if(drawing==='point'){newFeature('Point',[e.latlng.lng,e.latlng.lat]);toast('Точка добавлена.');}
  else if(drawing==='line'||drawing==='polygon'){const last=draft[draft.length-1];if(!last||map.distance(last,e.latlng)>1){draft.push(e.latlng);updateDraft();}}
 });
 map.on('dblclick',e=>{if(drawing==='line'||drawing==='polygon'){L.DomEvent.preventDefault(e.originalEvent);finishDraw();}});
 map.on('mousemove',e=>{showPixel(e.latlng);if(drawing==='line'||drawing==='polygon')updateDraft(e.latlng);});
 map.on('mouseout',()=>{$('coordinates').textContent='Координаты: наведите на карту';$('pixelValue').textContent='';});
 map.on('moveend zoomend',()=>{updateScale();updateGrid();});
}
async function init(){
 try{
  const [m,geo,ps]=await Promise.all([fetch('assets/data/layers.json').then(r=>r.json()),fetch('assets/data/district.geojson').then(r=>r.json()),fetch('assets/data/places.json').then(r=>r.ok?r.json():[]).catch(()=>[])]);
  meta=m;places=Array.isArray(ps)?ps:[];items=meta.layers.map(a=>({...a,active:false}));
  map=L.map('map',{zoomControl:true,preferCanvas:false,minZoom:2,zoomSnap:.25});
  for(const [name,z] of [['raster',350],['sourcePolygons',420],['grid',430],['sourceLines',440],['boundary',450],['sourcePoints',460],['draw',470],['places',480]]){const pane=map.createPane(name);pane.style.zIndex=z;if(name==='grid'||name==='raster')pane.style.pointerEvents='none';}
  bases=createBases();setBase('map');L.control.scale({position:'bottomleft',imperial:false,maxWidth:110}).addTo(map);
  districtLayer=L.geoJSON(geo,{pane:'boundary',style:{color:'#247350',weight:2.8,fillColor:'#49966b',fillOpacity:.035,dashArray:null},interactive:false}).addTo(map);
  map.attributionControl.addAttribution('Граница: © OpenStreetMap');
  districtBounds=districtLayer.getBounds();$('districtArea').textContent='Площадь по границе: '+fmt(meta.district.area,1)+' км²';
  syncLayout();
  if(window.innerWidth<=900)setPanel(false);
  await loadSources();
  fitDistrict();map.invalidateSize();
  renderLayers();setHandlers();selectItem(geologyItem()||items[0]);
  try{const saved=JSON.parse(localStorage.getItem('meleuz-map-v1')||'[]');if(Array.isArray(saved)){for(const f of saved){const s=sanitizeFeature(f);if(s){drawFeatures.push(s);refreshFeature(s);}}}}catch(e){console.warn(e);}
  renderFeatures();updateScale();
  setTimeout(()=>map.invalidateSize(),250);
 }catch(e){console.error(e);$('layers').textContent='Не удалось загрузить карту: '+e.message;$('locationTitle').textContent='Ошибка загрузки';}
}
init();
