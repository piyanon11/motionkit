// Pure parts of the After Effects kit (no DOM), shared with tests.
import { animated, bake, clipsOf, maskBox, reveals, type Layer, type Mask, type Transform } from "./model.ts";
import { aeEase, props, type Key, type Prop } from "./keys.ts";

export type AEKey = {
  t: number;
  v: number;
  hold: boolean;
  in: [number, number]; // speed, influence %
  out: [number, number];
};
/** Keys in comp time with AE speed/influence; presets are baked first. */
export function aeTrack(l: Layer, fps: number, at?: (t: number) => Transform) {
  const src = at || animated(l) ? bake(l, fps, at) : l;
  const keys: Partial<Record<Prop, AEKey[]>> = {};
  const statics = {
    x: src.x,
    y: src.y,
    scale: src.scale,
    rotation: src.rotation,
    opacity: src.opacity,
  };
  for (const p of props) {
    const list = src.keys?.[p];
    if (!list?.length) continue;
    if (list.length === 1) {
      statics[p] = list[0].v;
      continue;
    }
    keys[p] = list.map((k: Key, i) => {
      const next = list[i + 1],
        prev = list[i - 1];
      const out = next ? aeEase(k, next)?.out : undefined;
      const inn = prev ? aeEase(prev, k)?.in : undefined;
      return {
        t: round(l.start + k.t),
        v: round(k.v),
        hold: k.ease === "hold",
        in: inn ? [round(inn.speed), round(inn.influence)] : [0, 33.333],
        out: out ? [round(out.speed), round(out.influence)] : [0, 33.333],
      };
    });
  }
  return { statics, keys };
}
const round = (v: number) => Math.round(v * 10000) / 10000;

/**
 * Wipe / Iris clips as AE Linear Wipe / Iris Wipe keys (comp time). Wipe
 * Angle is turned so the revealed side matches the preview.
 */
export function aeWipes(l: Layer, w: number, h: number) {
  const out: { kind: "Wipe" | "Iris"; angle: number; feather: number; keys: { t: number; v: number }[] }[] = [];
  for (const c of clipsOf(l)) {
    if (c.kind !== "Wipe" && c.kind !== "Iris") continue;
    const soft = ((c.amount ?? 10) / 100) * Math.min(2, c.strength / 100);
    const keys = [];
    for (let i = 0; i <= 6; i++) {
      const t = l.start + c.start + (c.duration * i) / 6;
      const r = reveals(l, t).find((v) => v.kind === c.kind);
      const shown = r?.shown ?? 1;
      keys.push({
        t: round(t),
        v: c.kind === "Wipe" ? round(100 * (1 - shown)) : round((Math.hypot(w, h) / 2) * shown * (1 + soft)),
      });
    }
    out.push({ kind: c.kind as "Wipe" | "Iris", angle: ((c.angle ?? 0) + 270) % 360, feather: round(soft * Math.max(w, h)), keys });
  }
  return out;
}
/**
 * Light Sweep clips as CC Light Sweep keys: the band centre crosses the
 * layer once per pass (layer pixels, comp time), held between passes.
 */
export function aeSweeps(l: Layer, w: number, h: number) {
  const out: { t: number; x: number; y: number; hold: boolean }[] = [];
  let intensity = 0,
    angle = 20;
  for (const c of clipsOf(l)) {
    if (c.kind !== "Light Sweep") continue;
    intensity = Math.max(intensity, ((c.amount ?? 85) * c.strength) / 100);
    angle = c.angle ?? 20;
    const r = (angle * Math.PI) / 180,
      dx = Math.cos(r),
      dy = Math.sin(r),
      reach = Math.abs(w * dx) + Math.abs(h * dy) * 1.3;
    const pass = Math.max(0.05, Math.min(c.period ?? c.duration, c.duration));
    for (let a = 0; a < c.duration - 0.01; a += pass) {
      // A pass that starts where the last ended begins one tick later, so the
      // held end key is not overwritten.
      const t0 = l.start + c.start + a + (a > 0 ? 0.01 : 0),
        t1 = l.start + c.start + Math.min(c.duration, a + pass);
      out.push({ t: round(t0), x: round(w / 2 - (dx * reach) / 2), y: round(h / 2 - (dy * reach) / 2), hold: false });
      out.push({ t: round(t1), x: round(w / 2 + (dx * reach) / 2), y: round(h / 2 + (dy * reach) / 2), hold: true });
    }
  }
  return out.length
    ? { keys: out, intensity: round(intensity), direction: angle, width: round(Math.max(w, h) * 0.12) }
    : undefined;
}

/** AE mask path in layer pixels (origin top-left of the layer's image). */
export function maskShape(m: Mask, w: number, h: number) {
  const b = maskBox(m, w, h);
  if (m.shape === "Rectangle")
    return {
      vertices: [
        [b.x, b.y],
        [b.x + b.w, b.y],
        [b.x + b.w, b.y + b.h],
        [b.x, b.y + b.h],
      ],
      inTangents: [[0, 0], [0, 0], [0, 0], [0, 0]],
      outTangents: [[0, 0], [0, 0], [0, 0], [0, 0]],
    };
  // Four-point bezier circle, the same construction AE's ellipse tool uses.
  const k = 0.5523,
    cx = b.x + b.w / 2,
    cy = b.y + b.h / 2,
    rx = b.w / 2,
    ry = b.h / 2;
  return {
    vertices: [
      [cx, cy - ry],
      [cx + rx, cy],
      [cx, cy + ry],
      [cx - rx, cy],
    ],
    inTangents: [
      [-rx * k, 0],
      [0, -ry * k],
      [rx * k, 0],
      [0, ry * k],
    ],
    outTangents: [
      [rx * k, 0],
      [0, ry * k],
      [-rx * k, 0],
      [0, -ry * k],
    ],
  };
}

// ExtendScript (ES3). Kept as plain text: data comes in as a JSON literal.
export function script(data: string) {
  return `(function(){
var data=${data};
var base=File($.fileName).parent;
function ease(s,i){return new KeyframeEase(s,Math.max(0.1,Math.min(100,i)));}
function setEase(prop,i,a,b){var n=(prop.value instanceof Array)?prop.value.length:1;
 for(var d=n;d>=1;d--){try{var x=[],y=[];for(var j=0;j<d;j++){x.push(a);y.push(b);}prop.setTemporalEaseAtKey(i,x,y);return;}catch(e){}}}
function animate(prop,keys,wrap){
 for(var i=0;i<keys.length;i++)prop.setValueAtTime(keys[i].t,wrap(keys[i].v));
 for(var i=0;i<keys.length;i++){var k=keys[i],n=prop.nearestKeyIndex(k.t);
  var inHold=i>0&&keys[i-1].hold,outHold=k.hold;
  prop.setInterpolationTypeAtKey(n,inHold?KeyframeInterpolationType.HOLD:KeyframeInterpolationType.BEZIER,outHold?KeyframeInterpolationType.HOLD:KeyframeInterpolationType.BEZIER);
  if(!inHold||!outHold)setEase(prop,n,ease(k["in"][0],k["in"][1]),ease(k.out[0],k.out[1]));}
}
function rect(w){var x=new Shape();x.vertices=[[0,0],[w,0],[w,data.height],[0,data.height]];x.closed=true;return x;}
function circ(r){var x=new Shape(),c=[data.width/2,data.height/2],k=0.5523*r;x.vertices=[[c[0],c[1]-r],[c[0]+r,c[1]],[c[0],c[1]+r],[c[0]-r,c[1]]];
 x.inTangents=[[-k,0],[0,-k],[k,0],[0,k]];x.outTangents=[[k,0],[0,k],[-k,0],[0,-k]];x.closed=true;return x;}
function one(v){return v;}
function pair(v){return [v,v];}
function transform(layer,l){
 var g=layer.property("ADBE Transform Group"),k=l.keys,s=l.statics;
 var pos=g.property("ADBE Position");
 if(k.x||k.y){pos.dimensionsSeparated=true;
  var px=g.property("ADBE Position_0"),py=g.property("ADBE Position_1");
  if(k.x)animate(px,k.x,one);else px.setValue(s.x);
  if(k.y)animate(py,k.y,one);else py.setValue(s.y);
 }else pos.setValue([s.x,s.y]);
 var sc=g.property("ADBE Scale");if(k.scale)animate(sc,k.scale,pair);else sc.setValue([s.scale,s.scale]);
 var r=g.property("ADBE Rotate Z");if(k.rotation)animate(r,k.rotation,one);else r.setValue(s.rotation);
 var o=g.property("ADBE Opacity");if(k.opacity)animate(o,k.opacity,one);else o.setValue(s.opacity);
}
function mask(layer,m){if(!m)return;
 var atom=layer.property("ADBE Mask Parade").addProperty("ADBE Mask Atom");
 var sh=new Shape();sh.vertices=m.vertices;sh.inTangents=m.inTangents;sh.outTangents=m.outTangents;sh.closed=true;
 atom.property("ADBE Mask Shape").setValue(sh);
 if(m.feather)atom.property("ADBE Mask Feather").setValue([m.feather,m.feather]);
 atom.inverted=m.inverted;
}
function fade(prop,t0,t1,a,b){prop.setValueAtTime(t0,a);prop.setValueAtTime(t1,b);
 for(var i=1;i<=prop.numKeys;i++)setEase(prop,i,ease(0,33.333),ease(0,33.333));}
if(!app.newProject())return;
app.beginUndoGroup("Import MotionKit");
var main,folder=app.project.items.addFolder("Assets"),cache={};
function footage(path){if(!cache[path]){cache[path]=app.project.importFile(new ImportOptions(File(base.fsName+"/"+path)));cache[path].parentFolder=folder;}return cache[path];}
try{
 main=app.project.items.addComp(data.name,data.width,data.height,1,data.duration,data.fps);
 var prev=null;
 for(var s=0;s<data.list.length;s++){var scene=data.list[s];
  var comp=app.project.items.addComp(scene.name,data.width,data.height,1,scene.duration,data.fps);
  var bg=comp.layers.addSolid(scene.bg,"Canvas",data.width,data.height,1,scene.duration);bg.locked=true;
  for(var i=0;i<scene.layers.length;i++){var l=scene.layers[i];
   var layer=comp.layers.add(footage(l.path));layer.name=l.name;layer.startTime=l.start-(l.video?l.video.offset:0);
   if(l.video&&l.video.loop){layer.timeRemapEnabled=true;layer.property("ADBE Time Remapping").expression="loopOut('cycle')";}
   layer.inPoint=l.start;try{layer.outPoint=l.end;}catch(e){}layer.enabled=l.enabled;
   transform(layer,l);mask(layer,l.mask);if(l.sweep)try{var fx=layer.property("ADBE Effect Parade").addProperty("CC Light Sweep"),ce=fx.property("Center");
    fx.property("Direction").setValue(l.sweep.direction);fx.property("Width").setValue(l.sweep.width);fx.property("Sweep Intensity").setValue(l.sweep.intensity);
    for(var q=0;q<l.sweep.keys.length;q++){var sk=l.sweep.keys[q];ce.setValueAtTime(sk.t,[sk.x,sk.y]);if(sk.hold)ce.setInterpolationTypeAtKey(ce.nearestKeyIndex(sk.t),KeyframeInterpolationType.LINEAR,KeyframeInterpolationType.HOLD);}}catch(e){}
   if(l.blend)try{layer.blendingMode=BlendingMode[l.blend];}catch(e){}
   if(l.anchor)try{var ap=layer.property("ADBE Transform Group").property("ADBE Anchor Point");ap.setValue([ap.value[0]+l.anchor[0],ap.value[1]+l.anchor[1]]);}catch(e){}
   if(l.skew)for(var sq=0;sq<l.skew.length;sq++)try{var tf=layer.property("ADBE Effect Parade").addProperty("ADBE Geometry2");
    (tf.property("Skew")||tf.property("ADBE Geometry2-0005")).setValue(l.skew[sq][0]);(tf.property("Skew Axis")||tf.property("ADBE Geometry2-0006")).setValue(l.skew[sq][1]);tf.name="Skew";}catch(e){}
   if(l.wipes)for(var wq=0;wq<l.wipes.length;wq++)try{var wp=l.wipes[wq],wf=layer.property("ADBE Effect Parade").addProperty(wp.kind=="Wipe"?"ADBE Linear Wipe":"ADBE Iris Wipe");
    if(wp.kind=="Wipe"){wf.property("ADBE Linear Wipe-0002").setValue(wp.angle);wf.property("ADBE Linear Wipe-0003").setValue(wp.feather);var wc=wf.property("ADBE Linear Wipe-0001");}
    else{try{wf.property("ADBE Iris Wipe-0002").setValue(32);}catch(e){}try{wf.property("ADBE Iris Wipe-0007").setValue(wp.feather);}catch(e){}var wc=wf.property("ADBE Iris Wipe-0003");}
    for(var wk=0;wk<wp.keys.length;wk++)wc.setValueAtTime(wp.keys[wk].t,wp.keys[wk].v);}catch(e){}
   if(l.blur){layer.motionBlur=true;comp.motionBlur=true;}
   if(l.text){var tl=comp.layers.addText(l.text.value),doc=tl.property("ADBE Text Properties").property("ADBE Text Document").value;
    try{doc.font=l.text.font;}catch(e){}
    doc.fontSize=l.text.size;doc.fillColor=l.text.color;doc.applyFill=true;doc.applyStroke=false;doc.tracking=l.text.tracking;
    try{doc.leading=l.text.leading;}catch(e){}
    doc.justification=l.text.align=="left"?ParagraphJustification.LEFT_JUSTIFY:l.text.align=="right"?ParagraphJustification.RIGHT_JUSTIFY:ParagraphJustification.CENTER_JUSTIFY;
    tl.property("ADBE Text Properties").property("ADBE Text Document").setValue(doc);
    var r=tl.sourceRectAtTime(l.start,false);tl.property("ADBE Transform Group").property("ADBE Anchor Point").setValue([r.left+r.width/2,r.top+r.height/2]);
    tl.name="Editable text - "+l.name;tl.startTime=0;tl.inPoint=l.start;tl.outPoint=l.end;transform(tl,l);tl.enabled=false;tl.moveBefore(layer);}
  }
  var page=main.layers.add(comp);page.startTime=scene.start;
  if(scene.fade&&scene.kind!="Cut"){var a=scene.start,b=scene.start+scene.fade,g=page.property("ADBE Transform Group");
   if(scene.kind=="Push left"||scene.kind=="Push up"){var h=scene.kind=="Push left";g.property("ADBE Position").dimensionsSeparated=true;
    fade(g.property(h?"ADBE Position_0":"ADBE Position_1"),a,b,h?data.width*1.5:data.height*1.5,h?data.width/2:data.height/2);
    if(prev){var q=prev.property("ADBE Transform Group");q.property("ADBE Position").dimensionsSeparated=true;
     fade(q.property(h?"ADBE Position_0":"ADBE Position_1"),a,b,h?data.width/2:data.height/2,h?-data.width/2:-data.height/2);}}
   else if(scene.kind=="Wipe"||scene.kind=="Iris"||scene.kind=="Sweep"){var m=page.property("ADBE Mask Parade").addProperty("ADBE Mask Atom"),p=m.property("ADBE Mask Shape");
    if(scene.kind=="Iris"){p.setValueAtTime(a,circ(0.1));p.setValueAtTime(b,circ(Math.sqrt(data.width*data.width+data.height*data.height)/2));}
    else{p.setValueAtTime(a,rect(0.1));p.setValueAtTime(b,rect(data.width));}}
   else if(scene.kind=="Flash"){var flash=main.layers.addSolid([1,1,1],"Flash",data.width,data.height,1,scene.fade);flash.startTime=a;
    var fo=flash.property("ADBE Transform Group").property("ADBE Opacity");fo.setValueAtTime(a,0);fo.setValueAtTime(a+scene.fade/2,100);fo.setValueAtTime(b,0);
    page.inPoint=a+scene.fade/2;}
   else{fade(g.property("ADBE Opacity"),a,b,0,100);
    if(scene.kind=="Zoom")fade(g.property("ADBE Scale"),a,b,[140,140],[100,100]);}
  }
  prev=page;
 }
 if(data.music){var song=main.layers.add(footage(data.music.path));song.name=data.music.name;song.startTime=data.music.offset;
  song.property("ADBE Audio Group").property("ADBE Audio Levels").setValue([data.music.db,data.music.db]);song.moveToEnd();}
 main.openInViewer();
}finally{app.endUndoGroup();}
var name=(data.name||"MotionKit").replace(/[\\\\\\/:*?"<>|]/g,"-");
var out=new File(base.fsName+"/"+name+".aep");
app.project.save(out);
alert("MotionKit: saved "+out.fsName);
})();`;
}
