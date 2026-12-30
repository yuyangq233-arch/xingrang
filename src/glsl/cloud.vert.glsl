attribute vec4 aClimate;
varying vec3 vUnit;
varying vec3 vFace;
varying float vWet;
void main(){
  vUnit=normalize(position);
  vFace=normalMatrix*vUnit;
  vWet=clamp(aClimate.y/1750.,0.,1.);
  gl_Position=projectionMatrix*modelViewMatrix*vec4(vUnit*1.033,1.);
}
