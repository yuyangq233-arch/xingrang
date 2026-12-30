varying vec3 vUnit;
varying vec3 vFace;
varying float vWet;
void main(){
  vec3 p=normalize(vUnit);
  vec3 face=normalize(vFace);
  float c=clouds(p,vWet);
  float light=dot(face,uLight);
  float front=clamp(face.z,0.,1.);
  float l=smoothstep(-.27,.48,light);
  float bright=1.-clouds(normalize(p+uLocalLight*.009),vWet)*.18;
  vec3 color=mix(vec3(.056,.103,.209),mix(vec3(.63,.771,.859),vec3(1.08,1.054,1.038),bright*c),l);
  color+=vec3(.06,.118,.19)*pow(1.-front,3.);
  float alpha=smoothstep(.09,.39,front)*c*uCloud*.88;
  gl_FragColor=vec4(color,alpha);
}
