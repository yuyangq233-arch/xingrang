varying vec2 vUV;
uniform vec3 uLight;
uniform float uLayerMix;
void main(){
  vec2 pos=(vUV-.5)*3.5;
  float r=length(pos);
  float d=max(0.,r-1.);
  float lit=dot(normalize(vec3(pos,.08)),uLight);
  float light=.21+.79*smoothstep(-.76,.81,lit);
  float blue=exp(-d*27.)*.84+exp(-d*6.8)*.29;
  float glow=exp(-d*90.);
  vec3 color=vec3(.045,.357,.89)*blue+vec3(.56,.815,.95)*glow*.9;
  color+=vec3(.039,.104,.274)*exp(-d*4.)*smoothstep(-.06,.7,lit);
  float coverage=max(.001,max(color.r,max(color.g,color.b)));
  gl_FragColor=vec4(color/coverage,min(1.,coverage*light*uLayerMix)*(1.-smoothstep(.57,.74,d)));
}
