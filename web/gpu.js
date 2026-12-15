"use strict";
function createMatcher() {
  const canvas = document.createElement("canvas");
  const gl = canvas.getContext("webgl2", {
    antialias: false,
    depth: false,
    powerPreference: "high-performance",
  });
  if (!gl) return null;
  const program = gl.createProgram();
  function attach(type, code) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, code);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  attach(
    gl.VERTEX_SHADER,
    `#version 300 es
 void main(){
   vec2 xy=vec2((gl_VertexID<<1)&2,gl_VertexID&2);
   gl_Position=vec4(xy*2.-1.,0.,1.);
 }`,
  );
  attach(
    gl.FRAGMENT_SHADER,
    `#version 300 es
 precision highp float;
 precision highp int;
 uniform highp sampler2D field,anchors,params;
 uniform vec2 size;
 uniform int count;
 out vec4 packedValue;
 float atPoint(vec2 p){
   if(any(lessThan(p,vec2(.5))) || any(greaterThanEqual(p,size-.5)))return 0.;
   return textureLod(field,p/size,0.).r;
 }
 void main(){
    vec4 pose=texelFetch(params,ivec2(gl_FragCoord.xy),0);
    mat2 R=mat2(pose.z,pose.w,-pose.w,pose.z);
    vec2 off=size*.5+pose.xy;
    float total=0.;
    for(int i=0;i<count;i++){
       vec4 pairUV=texelFetch(anchors,ivec2(i,0),0);
       total+=atPoint(R*pairUV.xy+off)-atPoint(R*pairUV.zw+off);
    }
    int code=int(round((1.+clamp(total/float(count),-1.,1.))*32767.));
    packedValue=vec4(float(code>>8)/255.,float(code&255)/255.,0.,1.);
 }`,
  );
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
  const addr = (name) => gl.getUniformLocation(program, name);
  return function gpu(field, w, h, pairs, candidates) {
    const width = 256,
      height = Math.ceil(candidates.length / width);
    canvas.width = width;
    canvas.height = height;
    gl.disable(gl.DITHER);
    gl.viewport(0, 0, width, height);
    gl.useProgram(program);
    const textures = [];
    function texture(unit, name, x, y, data, linear = false) {
      const t = gl.createTexture();
      textures.push(t);
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, linear ? gl.LINEAR : gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, linear ? gl.LINEAR : gl.NEAREST);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        linear ? gl.R8 : gl.RGBA32F,
        x,
        y,
        0,
        linear ? gl.RED : gl.RGBA,
        linear ? gl.UNSIGNED_BYTE : gl.FLOAT,
        data,
      );
      gl.uniform1i(addr(name), unit);
    }
    try {
      const poses = new Float32Array(width * height * 4);
      candidates.forEach(({ x, y, angle }, i) => {
        const r = (angle * Math.PI) / 180;
        poses.set([x, y, Math.cos(r), Math.sin(r)], i * 4);
      });
      texture(0, "field", w, h, field, true);
      texture(1, "anchors", pairs.length, 1, new Float32Array(pairs.flat()));
      texture(2, "params", width, height, poses);
      gl.uniform2f(addr("size"), w, h);
      gl.uniform1i(addr("count"), pairs.length);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      const bytes = new Uint8Array(poses.length);
      gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
      if (gl.isContextLost() || gl.getError() !== gl.NO_ERROR) throw Error("WebGL2 unavailable");
      return candidates.map((_, i) => (bytes[4 * i] * 256 + bytes[4 * i + 1]) / 32767 - 1);
    } finally {
      for (const t of textures) gl.deleteTexture(t);
    }
  };
}
