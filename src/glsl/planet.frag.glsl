varying vec3 vUnit;
varying vec3 vN;
varying vec3 vFace;
varying vec4 vTerrain;
varying vec4 vClimate;
varying vec2 vMark;

// Screen-space gradient of the fine relief, transformed into the tangent plane.
vec3 bump(vec3 p,vec3 normal,float h) {
  vec3 dx=dFdx(p), dy=dFdy(p);
  vec3 r1=cross(dy,normal), r2=cross(normal,dx);
  float det=dot(dx,r1);
  vec3 grad=sign(det)*(dFdx(h)*r1+dFdy(h)*r2);
  return normalize(abs(det)*normal-grad);
}
void main() {
  vec3 p=normalize(vUnit), face=normalize(vFace), normal=normalize(vN);
  float front=sat(face.z);
  float H=vTerrain.x, D=vTerrain.y, flow=vTerrain.z;
  float t=vClimate.x, rain=vClimate.y, V=vClimate.z;
  vec3 warp=rand3(p*16.);
  float wide=fractal(p*19.+warp*.38);
  float detail=fractal(p*83.+warp*1.5);
  vec3 fine=rand3(p*383.);
  float fuzz=n(p*895.);
  float grit=detail+.34*fine.x+.19*fuzz;
  float mount=smoothstep(.37,3.7,H);
  float rel=(wide*.53+grit*.57);
  float h=H+rel*(.6+1.66*mount);
  float coast=D-.59*rel;
  float aa=max(.007,min(.056,fwidth(coast)*.55));
  float wet=smoothstep(-aa,aa,coast);
  float depth=max(coast,0.);
  float veg=sat(V+wide*.36+grit*.255);
  float ct=t-5.*rel+grit*6.;
  float ice=1.-smoothstep(-6.1,-1.6,ct+grit*8.1);
  float snow=1.-smoothstep(-5.,1.6,ct+.002*(780.-rain)+(1.-mount)*1.3+detail*14.);
  float basin=smoothstep(.26,.55,vMark.y);

  // Ridged strata, small-scale canopy noise and a narrow light tidal fringe.
  float rocks=1.-abs(n(p*86.+warp*2.))*2.;
  float relief=(grit+rocks*.34+wide*.44)*(.00081+.0056*mount);
  relief*=1.-wet*.95;
  vec3 N=bump(face,normalize(mix(normal,face,wet*.96)),relief);
  float light=dot(face,uLight);
  float slope=dot(N,uLight);
  float sun=smoothstep(-.19,.16,light);
  float forward=pow(sat(dot(reflect(-uLight,face),vec3(0.,0.,1.))),31.);
  float diffuse=sat(slope*.78+.285);
  float shade=mix(.095,.44+diffuse*.67,sun);
  shade*=mix(.77,1.,vTerrain.w);
  vec3 col;
  if(uLayer==0) {
    vec3 arid=mix(vec3(.712,.439,.254),vec3(.926,.807,.57),sat(.46+wide*1.7+grit*.53));
    arid=mix(arid,vec3(.616,.57,.435),1.-smoothstep(-1.,17.,t));
    vec3 meadow=mix(vec3(.721,.702,.36),vec3(.401,.62,.307),smoothstep(.21,.61,veg));
    vec3 forest=mix(vec3(.091,.364,.207),vec3(.056,.307,.172),smoothstep(620.,2120.,rain));
    forest=mix(forest,vec3(.248,.44,.219),1.-smoothstep(3.,17.,t));
    vec3 land=mix(mix(arid,meadow,smoothstep(.08,.45,veg)),forest,smoothstep(.44,.89,veg));
    vec3 stone=mix(vec3(.38,.315,.259),vec3(.684,.583,.452),sat(.59+wide+grit));
    float alpine=smoothstep(1.73,4.83,h+grit*1.6);
    land=mix(land,stone,sat(alpine+.22*(1.-sat(dot(face,N)) )));
    land*=1.+grit*.42+wide*.21;
    land=mix(land,vec3(.96,.85,.593),(.96-veg*.5)*(1.-smoothstep(.0,.128,abs(coast)))*smoothstep(.03,.6,vClimate.w));
    land=mix(land,vec3(.846,.904,.96)+grit*.18,snow);
    land=mix(land,vec3(.175,.12,.105)*(1.+grit),sat(vMark.x)*.92);
    vec3 abyss=vec3(.012,.097,.224);
    vec3 shelf=mix(vec3(.012,.205,.418),vec3(.028,.39,.59),sat(.57+wide+grit*.31));
    vec3 sea=mix(abyss,shelf,exp(-depth*1.04));
    sea=mix(sea,vec3(.02,.643,.697)+wide*.096,exp(-depth*4.5));
    sea=mix(sea,vec3(.032,.375,.494)+.11*wide,(1.-smoothstep(.05,.79,vClimate.w))*.67);
    sea+=vec3(.47,.69,.66)*(1.-smoothstep(.0,.075,depth))*.25;
    sea+=vec3(.11,.134,.15)*(wide*.28+grit*.115);
    float wave=n(p*320.+vec3(uClock*.13,0.,0.));
    sea+=vec3(.92,.877,.73)*forward*(.36+.26*wave+.25*detail);
    sea=mix(sea,vec3(.704,.866,.926)+grit*.18,ice);
    col=mix(land,sea,wet);
    float shadow=0.;
    if(uCloud>.01) shadow=clouds(normalize(p+uLocalLight*.032),sat(rain/1750.))*.29*uCloud;
    col*=shade*(1.-shadow);
    col*=mix(vec3(.56,.756,1.15),vec3(1.058,1.02,.969),sat(sun+light*.05));
  } else {
    col=thematic(uLayer,H,t,rain,V,flow,wet);
    col*=.77+.26*diffuse+.05*grit;
    if (uLayer==2||uLayer==3) col*=1.-wet*.23;
    col+=vec3(.66,.89,.91)*.42*(1.-smoothstep(0.,max(.026,1.1*aa),abs(coast)));
    if(uLayer==1){
      float lines=abs(fract(H*.5+.5)-.5)*2.;
      col*=1.-.23*(1.-smoothstep(.0,max(.025,fwidth(H)*1.25),lines));
    }
    vec2 ll=vec2(atan(p.x,p.z),asin(clamp(p.y,-1.,1.)))*3.8197186;
    vec2 d=abs(fract(ll+.5)-.5)/max(vec2(.00001),fwidth(ll));
    col+=vec3(.59,.78,.82)*.096*(1.-smoothstep(.12,.85,min(d.x,d.y)));
  }
  col=mix(col,vec3(.99,.648,.222),basin*.31);
  float rim=1.-front;
  float air=(.21+.79*smoothstep(-.65,.8,light))*(uLayer==0?1.:.44);
  col+=vec3(.089,.358,.746)*pow(rim,2.8)*air;
  col=mix(col,vec3(.368,.786,1.0),pow(rim,5.4)*air*.88);
  col+=vec3(.112,.298,.492)*pow(rim,12.)*air;
  col+=vec3(.171,.345,.537)*(.052+rim*.052)*sun;
  if(uAge<3.) {
    float d=length(p-uEvent.xyz)/uEvent.w;
    float x=uAge;
    float pulse=1.-smoothstep(.0,2.75,x);
    float shock=exp(-abs(d-x*1.22)*22.)*pulse;
    col+=vec3(1.9,.77,.206)*(pulse*exp(-d*d*1.48)*exp(-2.65*x)*4.+shock);
    col+=vec3(1.1,.224,.02)*exp(-abs(d-.89)*12.)*pulse*(.8+grit);
  }
  if(uBrush.w>0.) {
    float dist=length(p-uBrush.xyz)/uBrush.w;
    float width=clamp(fwidth(dist)*1.15,.001,.14);
    float edge=1.-smoothstep(width*.35,width*1.54,abs(dist-1.));
    float crosshair=1.-smoothstep(width*.49,width*1.75,dist);
    col=mix(col,uTint,.155*(1.-smoothstep(.76,1.,dist)));
    col=mix(col,vec3(.008,.05,.08),.54*(1.-smoothstep(width,width*2.42,abs(dist-1.))));
    col=mix(col,uTint,max(edge,crosshair));
  }
  gl_FragColor=vec4(col,1.);
}
