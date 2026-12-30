attribute vec4 aTerrain;   // height, signed water, drainage, ambient occlusion
attribute vec4 aClimate;   // temperature, rain, vegetation potential, sea
attribute vec3 aHistory;
attribute vec2 aMark;      // burned ground, selected catchment
varying vec3 vUnit;
varying vec3 vN;
varying vec3 vFace;
varying vec4 vTerrain;
varying vec4 vClimate;
varying vec2 vMark;
void main() {
  vUnit=normalize(position);
  vN=normalMatrix*normal;
  vFace=normalMatrix*vUnit;
  vTerrain=aTerrain;
  vClimate=vec4(mix(aHistory,aClimate.xyz,uBlend),aClimate.w);
  vMark=aMark;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
}
