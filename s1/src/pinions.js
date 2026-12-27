/* © Разработка игр CG · Остров Заката · 3.0.9 · vk.ru/craftgamescg · См. RIGHTS.txt */
/* Articulated flight surfaces. One indexed buffer, instanced by reflection.
   Coordinates in metres relative to the upper spine. Uses Three r128. */
(function(host){
'use strict';
const names=['Ангел рассвета','Божество дракона','Пепельный демон']
function create(T,kind=0,detailed=false){
 kind=kind===1||kind===2?kind:0
 const angel=!kind,drake=kind===1,devil=kind===2
 let seed=7193+433*kind
 const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
 const pi=Math.PI,sin=Math.sin,cos=Math.cos,pow=Math.pow,clamp=x=>Math.max(0,Math.min(1,x))
 const V=(x,y,z)=>new T.Vector3(x,y,z),plus=(a,x=0,y=0,z=0)=>a.clone().add(V(x,y,z))
 const blend=(a,b,t)=>a.clone().lerp(b,t)
 const curve=(a,b,c,t)=>blend(blend(a,b,t),blend(b,c,t),t)
 const path=ps=>{const c=new T.CatmullRomCurve3(ps);return t=>c.getPoint(clamp(t))}
 const pos=[],tags=[],uv=[],faces=[]
 // Surface coordinates are independent of tessellation. Fine features are filtered in the shader.
 function patch(nx,ny,type,seed,len,w,point){
  const k=pos.length/3
  for(let i=0;i<=ny;i++)for(let j=0;j<=nx;j++){
   const x=j/nx,t=i/ny,q=point(x,t)
   pos.push(q.x,q.y,q.z);uv.push(x,t);tags.push(type,seed,len,w)
   if(i&&j){const a=k+i*(nx+1)+j;faces.push(a-nx-2,a-nx-1,a-1,a-1,a-nx-1,a)}
  }
 }
 function vane(a,b,c,width,layer=0,side=1){
  const len=a.distanceTo(c),r=rand(),curl=(rand()-.44)*.063,roll=(rand()-.5)*.46
  const n=layer===0?detailed?37:21:layer===1?detailed?20:12:detailed?12:8
  const center=t=>curve(a,b,c,t),D=c.clone().sub(a).normalize()
  patch(layer===0&&detailed?10:6,n,0,r,len,layer,(x,t)=>{
   const u=2*x-1,U=Math.abs(u),p=center(t)
   const d=blend(b.clone().sub(a),c.clone().sub(b),t).normalize()
   const skew=.17+.15*r
   const round=(layer===0?.57:layer===1?.59:.49)
   let w=width*pow(Math.max(.00005,sin(pi*pow(t,1.08+layer*.12))),round)*(1-.18*t)
   w*=1+.04*sin(t*16+r*71)+.018*sin(t*44+r*17)
   const l=u*w*(1+skew*Math.sign(u))
   p.x+=d.y*l
   p.y-=d.x*l
   p.z+=side*(w*((1-U)*.29+u*(roll+.51-t*.47))+.035*sin(t*pi)+curl*t*t*.42)
   p.addScaledVector(D,-U*w*(.41+.36*t))
   return p
  })
 }
 function plumage(){
  // Long flight feathers splay outward from the wrist. Shorter inner feathers hang from the forearm.
  const contour=path([V(.046,-.034,-.02),V(.31,.14,-.26),V(.48,.46,-.38),V(.77,.745,-.36),V(1.11,.835,-.27),V(1.5,.963,-.32),V(1.79,1.17,-.41)])
  const tips=[
   [.28,-.85],[.40,-1.03],[.52,-1.055],[.65,-1.01],[.76,-.965],[.87,-.894],[1.02,-.84],[1.16,-.76],[1.28,-.65],[1.43,-.56],
   [1.60,-.458],[1.78,-.31],[1.96,-.16],[2.12,.03],[2.30,.26],[2.44,.52],[2.52,.8],[2.53,1.08],[2.48,1.36],[2.38,1.59],[2.255,1.78],[2.04,1.94]
  ]
  function end(t){
   const i=Math.min(tips.length-1.00001,t*(tips.length-1)),a=tips[Math.floor(i)],b=tips[Math.ceil(i)],s=i%1
   return V(a[0]*(1-s)+b[0]*s,a[1]*(1-s)+b[1]*s,-.28-.52*t-.22*sin(t*pi))
  }
  function feather(t,h,w,layer,side){
   const far=clamp((t-.52)*2.1)
   const a=contour(.013+t*.79)
   const e=end(t)
   const b=blend(a,e,.54)
   b.x+=.105+.32*far
   b.y-=.14+.24*far
   b.z-=.16*sin(t*pi)+.046
   const c=curve(a,b,e,h)
   c.x+=.038*(rand()-.5);c.y+=.041*(rand()-.5)
   const d=blend(a,b,h)
   if(layer){
    const shift=side*(layer===1?.113:.186)
    a.z+=shift*.75;d.z+=shift;c.z+=shift;d.y+=.038
   }
   vane(a,d,c,w,layer,side)
  }
  tips.forEach((v,i)=>feather(i/(tips.length-1),1,(i<=9?.133:.184)*(.98+rand()*.12),0,1))
  for(const z of [-1,1]){
   for(let i=0;i<=18;i++)feather(i/18,.62+.059*rand()+.063*sin(i*.53),.143+rand()*.033,1,z)
   for(let i=0;i<=16;i++)feather(i/16,.375+.063*rand(),.117+rand()*.041,2,z)
   // Lay the small scapular feathers along the ridgeline up to the alula.
   for(let row=0;row<3;row++)for(let k=0;k<15-row;k++){
    const t=.012+k*.061,zs=z*(.260-row*.020)
    const a=contour(t),b=contour(t+.08),c=contour(t+.179)
    a.z+=.51*zs;b.z+=zs;c.z+=zs+.021*z
    a.y+=.075;b.y+=.095-.053*row;c.y+=.06-.165*row+.07*rand()
    c.x+=.105;b.x+=.035
    vane(a,b,c,.086+rand()*.047,3,z)
   }
  }
  for(let k=0;k<9;k++){
   let t=.09+k*.09,a=contour(t),b=contour(t+.105),c=contour(t+.193)
   a.y+=.005;b.y+=.163;c.y+=.123+.07*rand()
   vane(a,b,c,.105,2,1)
  }
 }
 // Parallel transport keeps a tube's cross section orientated through sharp turns.
 function tube(route,rad,type=2,steps=14,sides=10,oval=.82,opt=0){
  const line=Array.isArray(route)?path(route):route
  let center,bin,perp,r,normal=V(0,0,1)
  patch(sides,steps,type,rand(),opt,0,(x,t)=>{
   if(!x){
    center=line(t)
    const tang=line(Math.min(1,t+.002)).sub(line(Math.max(0,t-.002))).normalize()
    bin=tang.clone().cross(normal).normalize();perp=bin.clone().cross(tang).normalize()
    normal=perp;r=rad(t)
   }
   const an=2*pi*x
   const w=r*(1+.04*cos(an*5+t*11))
   return center.clone().addScaledVector(bin,sin(an)*w).addScaledVector(perp,cos(an)*w*oval)
  })
 }
 function horn(p,h,x,z,width,light=false){
  tube([p,plus(p,-x*.012,h*.28,z*.27),plus(p,x*.28,h*.75,z*.66),plus(p,x,h,z)],t=>width*pow(Math.max(.0001,1-t),1.08)*(1+.053*sin(t*36)),3,14,9,1,light?1:0)
 }
 function scale(a,b,w,s,lit=0){
  const d=b.clone().sub(a).normalize(),u=V(-d.y,d.x,0)
  patch(6,5,4,rand(),lit,s,(x,t)=>{
   const l=(2*x-1),p=blend(a,b,t)
   p.addScaledVector(u,w*l*pow(Math.max(.001,sin(pi*t)),.69))
   p.z+=s*w*(1-l*l)*sin(pi*t)*.68
   return p
  })
 }
 function hide(){
  const root=V(.055,-.02,-.024),elbow=drake?V(.46,.13,-.41):V(.49,.024,-.47),wrist=drake?V(1.02,1.022,-.373):V(.76,1.14,-.25)
  const digits=drake?[
   [root,elbow,plus(wrist,-.23,-.33,0)],
   [V(.49,-.968,-.53),V(.63,-.44,-.56),V(.78,.32,-.54)],
   [V(1.305,-.996,-.81),V(1.34,-.42,-.75),V(1.23,.41,-.5)],
   [V(2.077,-.693,-1.05),V(1.98,.002,-.98),V(1.62,.68,-.58)],
   [V(2.585,.065,-.97),V(2.32,.624,-.84),V(1.805,1.05,-.51)],
   [V(2.73,1.128,-.73),V(2.14,1.204,-.53),V(1.565,1.148,-.437)]
  ]:[
   [root,elbow,plus(wrist,-.018,-.36,0)],
   [V(.56,-.92,-.41),V(.72,-.445,-.588),V(.81,.359,-.44)],
   [V(1.18,-1.078,-.64),V(1.34,-.28,-.85),V(1.152,.593,-.48)],
   [V(1.96,-.73,-1.12),V(1.919,.108,-.92),V(1.466,.843,-.56)],
   [V(2.525,-.106,-.97),V(2.299,.623,-.89),V(1.72,1.156,-.47)],
   [V(2.55,1.554,-.798),V(1.93,1.21,-.57),V(1.27,1.19,-.389)]
  ]
  const ribs=digits.map(([tip,b,a])=>path([wrist,a,b,tip]))
  for(let k=0;k<5;k++){
   let left=ribs[k],right=ribs[k+1]
   const bite=k===0?.12:k===4?.27:.22
   function web(x,t){
    const sag=pow(Math.max(0,sin(x*pi)),.73)
    const cut=bite*(devil?1.64:.84)*sag
    const l=left(t*(1-cut)),r=right(t*(1-cut))
    const p=blend(l,r,x)
    if(!k)p.y-=.53*sin(pi*x)*t*t
    p.z-=sag*(.061*t+.165*sin(pi*t))*(.87+.28*k/5)
    p.z+=.019*sin(21*x+t*3+k*.68)*sag*t
    p.y+=.014*sin(x*24+k)*t*t
    return p
   }
   patch(detailed?42:25,detailed?36:20,1,rand(),k,0,web)
   // Fine tendons and asymmetric arborizing vessels embedded in each membrane.
   for(let j=1;j<=4;j++){
    const side=j%2===0?1:0,sig=side?-1:1,base=.1+j*.109+rand()*.04
    const vein=t=>[side+sig*(.027+.40*t+.021*sin(t*16+j)*t),base+t*(.96-base)]
    const vessel=(fn,r)=>tube(t=>{const [u,v]=fn(t);return web(u,v)},t=>r*(1.015-t),5,detailed?17:9,4,1)
    vessel(vein,.0076)
    if(detailed)for(let l=0;l<3;l++){
     const [a,b]=vein(.17+l*.21)
     vessel(t=>[a+sig*t*(l%2?-.12:.24),b+t*.122],.003)
    }
   }
  }
  ribs.forEach((f,i)=>{
   if(!i)return
   const thick=.052+(i===5?.04:i===1?.018:0)
   tube(f,t=>thick*(1-.83*t)*(.97+.21*Math.exp(-900*(t-.46)**2)),2,28,10,.89)
   for(let s of [-1,1]){
    tube(t=>plus(f(t),0,0,s*thick*(.7-t*.59)),t=>.010*(1.1-t),3,18,5,1,2)
   }
   const a=f(.953),b=f(1),d=b.clone().sub(a).normalize()
   tube([a,b,b.clone().addScaledVector(d,devil?.154:.086).add(V(.022,.02,.018))],t=>.023*(1-t*t),3,12,8)
   for(let j=0;j<6;j++){
    const t=.14+j*.042
    scale(plus(f(t),0,.005,thick*(1-t)),plus(f(t+.09),0,.019,thick*(1-t)),.064-j*.006,1,.4)
   }
  })
  const shoulder=path([root,plus(root,.17,.133,-.12),elbow]),arm=ribs[0]
  tube(shoulder,t=>.071+.058*sin(pi*t)+.028*t,2,18,15)
  tube(arm,t=>.088+.021*cos(t*12)+.047*Math.exp(-60*(t-.7)**2),2,28,16)
  for(const s of [-1,1]){
   for(let j=0;j<4;j++)for(let i=0;i<15;i++){
    const t=.99-(i+.275*(j%2))*.058,a=arm(t),b=arm(t-.154)
    const d=b.clone().sub(a).normalize(),u=V(-d.y,d.x,0)
    const z=(j===0||j===3?.07:.103)*s
    a.addScaledVector(u,(j-1.6)*.052);b.addScaledVector(u,(j-1.8)*.080)
    a.z+=z;b.z+=z+s*.022
    scale(a,b,.055+.014*rand(),s,j===3?.55:.12)
   }
  }
  for(let i=0;i<12;i++){
   const k=i/12,p=ribs[5](k)
   const size=i%3===0?.24:.113
   horn(plus(p,0,.03,0),size*(.84-k*.63),size*.87,-.06,.062*(1-k*.63))
  }
  for(let i=0;i<7;i++){
   const p=arm(.51-i*.065)
   horn(plus(p,-.04,.02,-.025),.134+.18*i/7,-.062+.15*i/7,-.053,.063)
  }
  if(devil){
   tube([plus(wrist,0,-.074,.014),plus(wrist,.021,.245,.031),plus(wrist,.268,.49,.07),plus(wrist,.572,.617,.033),plus(wrist,.84,.668,-.09)],
    t=>.116*pow(1.0001-t,1.33)*(1+.051*sin(56*t)),3,29,12,1,1)
   horn(plus(wrist,-.068,.034,.002),.44,.11,-.11,.082)
   for(let k=0;k<3;k++){
    const p=arm(.33+k*.09)
    horn(p,.167,-.27,.06,.077)
   }
  }else{
   horn(wrist,.505,.275,-.08,.121,true)
   horn(plus(wrist,.126,.024,-.05),.396,.38,-.16,.098)
   horn(plus(wrist,.251,.07,-.07),.27,.307,-.19,.079)
  }
  for(let i=0;i<5;i++){
   const a=plus(wrist,(i-2)*.07,-.064-.04*Math.abs(i-2),.097)
   scale(a,plus(a,.138,.212,.025),.081,1,.95)
  }
 }
 if(angel)plumage();else hide()
 const geo=new T.BufferGeometry()
 for(const [name,arr,size] of [['position',pos,3],['uv',uv,2],['flightData',tags,4]])geo.setAttribute(name,new T.Float32BufferAttribute(arr,size))
 geo.setIndex(faces);geo.computeVertexNormals();geo.computeBoundingSphere()
 const time={value:0},tuck={value:0},stride={value:0},shade={value:1}
 const g=new T.Group();g.name='Крылья · '+names[kind]
 const material=new T.ShaderMaterial({
  uniforms:{clock:time,tuck,stepRate:stride,shade},side:T.DoubleSide,
  vertexShader:vertex,fragmentShader:fragment,
  defines:{STYLE:kind},fog:false
 })
 for(const sign of [-1,1]){
  const m=new T.Mesh(geo,material)
  m.scale.x=sign;m.position.x=.074*sign
  m.frustumCulled=false;g.add(m)
 }
 g.userData.flight={kind,update(t,fold=0,motion=0,light=1){time.value=t;tuck.value=fold;stride.value=motion;shade.value=light},dispose(){geo.dispose();material.dispose()}}
 return g
}
const vertex=`
attribute vec4 flightData;
varying vec4 data;
varying vec2 coord;
varying vec3 N,P,eye;
uniform float clock,tuck,stepRate;
mat2 rot(float t){float c=cos(t),s=sin(t);return mat2(c,s,-s,c);}
void main(){
 data=flightData;coord=uv;
 vec3 p=position,n=normal;P=p;
 float outboard=smoothstep(.38,2.25,p.x),arm=smoothstep(.06,.91,p.x);
 float pulse=clock*(1.72+stepRate*.12);
 float lift=sin(pulse-outboard*.72)*.045+stepRate*.045*sin(clock*4.9-outboard*.68);
 float ease=tuck*tuck*(3.-2.*tuck);
 float elbow=lift-.075*stepRate-.16*ease;
 float wrist=(.05*stepRate+.035*sin(pulse-.8))*outboard-.50*ease*outboard;
 mat2 up=rot(elbow),tip=rot(wrist);
 p.xy=up*(vec2(.73,.65)+tip*(p.xy-vec2(.73,.65)));n.xy=up*tip*n.xy;
 // Fold the wing back and raise the outer fingers. Keep its silhouette inside the mount's wingspan.
 float curl=arm*(.043*sin(pulse+.75)+.052*stepRate+.40*ease)+outboard*(.053*sin(pulse-.37)+.25*ease);
 mat2 sweep=rot(-curl);
 p.xz=sweep*p.xz;n.xz=sweep*n.xz;
 p.x*=1.-.53*ease;p.z*=1.-.67*ease;p.y*=1.-.19*ease;
 p.y+=ease*arm*.30;
 #if STYLE==0
 p.z+=.011*coord.y*coord.y*sin(clock*3.1+P.y*4.+data.y*3.);
 #endif
 vec4 view=modelViewMatrix*vec4(p,1.);
 N=normalize(normalMatrix*n);eye=-view.xyz;gl_Position=projectionMatrix*view;
}`
const fragment=`
varying vec4 data;
varying vec2 coord;
varying vec3 N,P,eye;
uniform float clock,shade;
float h(vec2 p){
 vec3 p3=fract(vec3(p.xyx)*vec3(.1031,.103,.0973));
 p3+=dot(p3,p3.yzx+33.33);
 return fract((p3.x+p3.y)*p3.z);
}
float noise(vec2 p){
 vec2 i=floor(p),u=fract(p);u*=u*(3.-2.*u);
 return mix(mix(h(i),h(i+vec2(1,0)),u.x),mix(h(i+vec2(0,1)),h(i+vec2(1)),u.x),u.y);
}
float grain(vec2 p){return noise(p)*.51+noise(p*2.35)*.27+noise(p*5.7)*.14+noise(p*13.8)*.08;}
float lineAA(float d,float r,float w){return 1.-smoothstep(max(0.,r-w),r+w,abs(d));}
void main(){
 vec3 n=normalize(N),v=normalize(eye);
 if(dot(n,v)<0.)n=-n;
 float rim=pow(1.-clamp(dot(n,v),0.,1.),2.);
 vec3 L=normalize(vec3(-.64,.86,.54));
 float dif=.5+.5*dot(n,L);
 float gloss=pow(max(0.,dot(n,normalize(v+L))),27.);
 float x=coord.x,t=coord.y,u=x*2.-1.,a=abs(u),seed=data.y;
 vec3 rgb;
 #if STYLE==0
 float tier=data.w, len=data.z;
 float l=t*len;
 float q=(l-.070*a-.033*a*a+.027*sin(t*4.5+seed)*a)*114.+seed*92.;
 float strand=(q+.087*sin(q*2.5))*1.16;
 float f=fract(strand),dd=clamp(fwidth(strand),.0,1.);
 float fl=h(vec2(floor(strand),seed*48.));
 float j=h(vec2(floor(q*.45),seed));
 float tooth=fract(q*.45);
 float split=smoothstep(.79,1.,j)*(.027+.177*pow(1.-abs(tooth-.5)*2.,2.));
 float side=1.-.022*fl-.029*noise(vec2(q*.38,seed))-.009*sin(q)+.004;
 if(a>side-split || (a>.58&&j>.925&&abs(tooth-.44)<.029*(a-.57)*5.))discard;
 float inner=smoothstep(.04,.44,t);
 float lap=smoothstep(.33,.86,t);
 vec3 shadow=vec3(.46,.398,.333),halfTone=vec3(.667,.629,.584),ivory=vec3(.997,.975,.907);
 if(tier<.5){shadow=vec3(.365,.395,.426);halfTone=vec3(.636,.660,.69);}
 float feather=.24*inner+.41*lap+.29*t+.04;
 rgb=mix(shadow,halfTone,smoothstep(.04,.62,feather));
 rgb=mix(rgb,ivory,smoothstep(.31,.98,feather));
 // Cooler shadow on the broad vane, pale sun on its edge.
 rgb*=vec3(.908,.926,.932)+.09*seed;
 rgb+=(u>0.?.026:-.034)*(1.-a*.7);
 rgb*=.97-.255*a*a+.055*pow(1.-a,2.);
 rgb+=vec3(.055,.016,-.027)*smoothstep(.41,.95,t);
 rgb*=.89+.15*dif+.049*rim;
 rgb+=.04*gloss+.022*noise(vec2(t*9.,seed*73.+u*2.));
 float filaments=(fl-.41)*.155+.088*(sin(f*6.283)-.11);
 rgb+=filaments*(1.-dd)*(.3+.70*a);
 rgb+=.058*(noise(vec2(strand*.28,seed+a))-.5);
 float rachis=mix(.039,.003,t)*min(1.05,.5+len);
 float aa=max(.003,fwidth(u)*.55);
 float shaft=lineAA(u,rachis,aa);
 rgb*=1.-.19*lineAA(u-.042,rachis*1.6,aa)*(1.-t);
 vec3 quill=mix(vec3(.59,.392,.18),vec3(1.,.945,.703),.48+.36*t+.16*sin(l*6.));
 rgb=mix(rgb,quill,shaft*min(1.,rachis/aa));
 rgb+=vec3(.13,.095,.045)*lineAA(side-split-a,.009,aa)*t;
 if(tier>2.5){
   float trim=smoothstep(.67,.94,t);
   rgb=mix(rgb,vec3(.96,.72,.39)*(.65+.44*dif),trim*.43);
 }
 rgb+=vec3(.055,.041,.013)*smoothstep(.59,1.,t);
 #else
 #if STYLE==1
 vec3 metal=vec3(.78,.432,.154),hot=vec3(1.,.64,.19),armor=vec3(.078,.26,.282);
 #else
 vec3 metal=vec3(.492,.211,.175),hot=vec3(1.,.114,.029),armor=vec3(.195,.109,.166);
 #endif
 if(data.x<1.5){
  // Thin skin between the fingers. Veins follow the line of tension.
  vec2 p=vec2(x*(.27+.79*t),t*1.82);
  float tissue=grain(6.*p+seed*149.),scale=noise(37.*p);
  float wrinkle=tissue*.58+scale*.17+noise(p*vec2(13.,5.))*.25;
  float edge=smoothstep(.0,.13,x)*smoothstep(.0,.13,1.-x);
  float rimNoise=grain(p*vec2(27.,7.));
  #if STYLE==2
   float erosion=smoothstep(.44,.82,rimNoise)*.163;
   if(t>1.-edge*erosion||((t>.68)&&edge>.76&&scale>.912&&rimNoise>.48))discard;
   vec3 wine=vec3(.35,.036,.058),ember=vec3(.93,.136,.047);
  #else
   float erosion=.015*rimNoise;
   if(t>1.-edge*erosion)discard;
   vec3 wine=vec3(.453,.136,.037),ember=vec3(1.,.641,.207);
  #endif
  float last=t+edge*erosion;
  float bar=smoothstep(.02,.85,t)*(.47+.53*edge);
  float sun=bar*(.40+.84*wrinkle)+.26*max(0.,P.y-.25)+.04*sin(1.4*clock+P.y*2.);
  float uv=x*6.+t*.75+.42*tissue+.051*scale;
  float grainy=grain(p*vec2(79.,36.));
  float veins=1.-smoothstep(.0,.052,abs(fract(uv)-.5));
  veins+=.55*(1.-smoothstep(.0,.054,abs(fract(uv*2.1-grainy*.31-t*4.)-.5)));
  rgb=mix(wine,ember,smoothstep(.05,1.,sun));
  rgb*=.83+.30*dif+.31*(grainy-.5)-.258*veins;
  rgb*=.46+.54*edge;
  rgb*=1.-.58*smoothstep(.833,1.,last);
  rgb+=hot*.6*smoothstep(.982,.999,last);
  rgb+=gloss*.070+rim*metal*.15;
 }else if(data.x<2.5){
  float w=grain(vec2(x*19.,t*25.));
  float tendon=sin(x*42.+t*9.+w*3.);
  rgb=armor*(.38+.69*dif+.42*w+.12*tendon)+metal*(.33*gloss+.25*rim);
  rgb+=vec3(.17,.18,.21)*gloss;
 }else if(data.x<3.5){
  float wall=sin(t*84.+sin(x*22.)*.64);
  float streak=grain(vec2(x*25.,t*7.));
  vec3 bone=mix(armor*.46,metal,smoothstep(.01,.91,t));
  bone=mix(bone,vec3(1.,.895,.68),pow(t,4.));
  if(data.z>1.5)bone=metal*.72;
  rgb=bone*(.53+.60*dif+.11*wall+.27*(streak-.5))+.217*gloss+rim*.053;
 }else if(data.x<4.5){
  float border=pow(a,3.);
  float w=grain(vec2(x*5.,t*3.)+seed);
  rgb=armor*(.35+.72*t+.46*dif+.58*(w-.5));
  rgb+=metal*(border*.59+pow(t,5.)*.46+data.z*.17)+vec3(.38,.38,.31)*gloss+rim*metal*.23;
  rgb+=hot*pow(t,6.)*data.z;
 }else{rgb=mix(armor*.35,metal*.45,t);}
 #endif
 rgb*=mix(vec3(.64,.695,.84),vec3(1.),shade);
 gl_FragColor=vec4(clamp(rgb,0.,1.),1.);
}`
host.SunsetWings={create,names}
})(window);
