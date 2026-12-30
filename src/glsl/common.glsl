precision highp sampler3D;
uniform sampler3D uVolume;
uniform vec3 uLight;
uniform vec3 uLocalLight;
uniform float uClock;
uniform float uCloud;
uniform float uZoom;
uniform float uRelief;
uniform int uLayer;
uniform vec4 uBrush;
uniform vec3 uTint;
uniform vec4 uEvent;
uniform float uAge;
uniform float uSunset;
uniform float uBlend;

const mat3 turn = mat3(.00, .80, .60, -.80, .36,-.48, -.60,-.48,.64);
float sat(float a){return clamp(a,0.,1.);}
float n(vec3 p){return texture(uVolume,p/96.0).x-.5;}
vec3 rand3(vec3 p){return texture(uVolume,p/96.0).xyz-.5;}
float fractal(vec3 p) {
  float a=n(p)*.57; p=turn*p*2.11;
  a+=n(p)*.29; p=turn*p*2.06;
  a+=n(p)*.15; p=turn*p*2.09;
  a+=n(p)*.074;
  return a;
}
vec3 spiral(vec3 p,vec3 axis,float strength,float extent){
  vec3 d=p-axis;
  float polar=dot(d,d);
  float angle=exp(-polar/extent)*strength;
  return p+cross(axis,d)*sin(angle)+cross(axis,cross(axis,d))*(1.-cos(angle));
}
float clouds(vec3 p, float wet) {
  float t=uClock*.0045;
  float a=t*(.58-.57*cos(p.y*9.))+sin(8.*p.y)*.082;
  p.xz=mat2(cos(a),sin(a),-sin(a),cos(a))*p.xz;
  vec3 raw=p;
  p=spiral(p,normalize(vec3(.725,.42,.545)),2.75,.026);
  p=spiral(p,normalize(vec3(-.79,-.36,.495)),-2.55,.041);
  p=spiral(p,normalize(vec3(.406,-.58,-.707)),-2.9,.03);
  p+=rand3(raw*27.)*.021;
  vec3 loc=p*5.7+vec3(t*.22,6.,2.2);
  vec3 warp=.54*rand3(loc*.72)+.21*rand3(turn*loc*1.7);
  vec3 s=(loc+warp)*vec3(1.,1.7,1.);
  float field=fractal(s)*.78+.26*fractal(s*3.8+warp*.72);
  field+=.17*n(s*15.)+.094*n(s*31.)+.036*n(s*58.);
  field+=.061*wet-.064*abs(p.y)-.057+.14*n(raw*13.2)+.142*n(raw*48.);
  return smoothstep(-.057,.189,field);
}
vec3 multi(float a,vec3 c0,vec3 c1,vec3 c2,vec3 c3,vec3 c4) {
  return mix(mix(mix(mix(c0,c1,sat(4.*a)),c2,sat(4.*a-1.)),c3,sat(4.*a-2.)),c4,sat(4.*a-3.));
}
vec3 thematic(int layer,float h,float t,float rain,float veg,float flow,float wet) {
  if(layer==1){
    if(wet>.5) return mix(vec3(.018,.071,.213),vec3(.155,.713,.768),exp(min(0.,h)*.51));
    return multi(sat(max(0.,h)*.205),vec3(.244,.49,.303),vec3(.7,.732,.39),vec3(.87,.614,.324),vec3(.55,.345,.257),vec3(1.,.95,.868));
  }
  if(layer==2) return multi(sat((t+35.)/75.),vec3(.152,.151,.484),vec3(.177,.565,.96),vec3(.51,.862,.826),vec3(1.,.72,.275),vec3(.89,.164,.16));
  if(layer==3) return multi(sat(sqrt(max(0.,rain)/3650.)),vec3(.69,.363,.19),vec3(.93,.776,.512),vec3(.27,.785,.682),vec3(.067,.535,.87),vec3(.28,.174,.676));
  if(layer==4) {
    vec3 land=mix(vec3(.116,.236,.282),vec3(.383,.534,.514),sat(h*.14));
    return mix(mix(land,vec3(.126,.467,.511),sat(flow*.02)*.46),vec3(.025,.097,.193),wet);
  }
  return mix(multi(veg,vec3(.692,.514,.326),vec3(.807,.769,.38),vec3(.473,.746,.30),vec3(.104,.586,.287),vec3(.011,.315,.207)),vec3(.037,.145,.243),wet);
}
