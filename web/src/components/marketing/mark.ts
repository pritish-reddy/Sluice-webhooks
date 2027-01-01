// Quadratic outline from public/brand/sluice-icon-color.svg in logo units.
function geometry() {
  const outline = [[2, 10]];
  function curve(x: number, y: number, endX: number, endY: number) {
    const [a, b] = outline.at(-1)!;
    for (let i = 1; i <= 10; i++) {
      const t = i / 10,
        s = 1 - t;
      outline.push([
        s * s * a + 2 * s * t * x + t * t * endX,
        s * s * b + 2 * s * t * y + t * t * endY,
      ]);
    }
  }
  curve(2, -2, 13, 3);
  outline.push([78, 33]);
  curve(87, 37.5, 78, 41.5);
  outline.push([43, 55.5]);
  curve(39, 57, 35, 55);
  outline.push([8, 42]);
  curve(2, 39, 2, 32);

  const vertices: number[] = [];
  // Extrude two opposing shells, rolling the edge normals around each bevel.
  for (const side of [1, -1]) {
    const ring = (angle: number, face: number) =>
      outline.map(([x, y], i) => {
        const edge = (j: number) => {
          const [x0, y0] = outline[j % outline.length];
          const [x1, y1] = outline[(j + 1) % outline.length];
          return Math.atan2(x0 - x1, y1 - y0);
        };
        const a = edge(i + outline.length - 1),
          b = edge(i);
        const n = Math.atan2(
          Math.sin(a) + Math.sin(b),
          Math.cos(a) + Math.cos(b),
        );
        const nx = Math.cos(n),
          ny = Math.sin(n);
        const inset = 2.3 * (1 - Math.sin(angle));
        return [
          (x - 42 - nx * inset) * side,
          (60 - y + ny * inset) * side,
          face * (6 + 2.3 * Math.cos(angle)),
          nx * side * Math.sin(angle),
          -ny * side * Math.sin(angle),
          face * Math.cos(angle),
          side,
        ];
      });
    let prev: number[][] | undefined;
    for (const face of [-1, 1]) {
      for (let step = 0; step <= 6; step++) {
        const angle = ((face < 0 ? step : 6 - step) * Math.PI) / 12;
        const points = ring(angle, face);
        points.forEach((p, i) => {
          const j = (i + 1) % points.length;
          if (prev)
            vertices.push(
              ...p,
              ...prev[i],
              ...prev[j],
              ...p,
              ...prev[j],
              ...points[j],
            );
          if (angle === 0)
            vertices.push(
              ...p,
              ...points[j],
              -6 * side,
              30 * side,
              face * 8.3,
              0,
              0,
              face,
              side,
            );
        });
        prev = points;
      }
    }
  }
  return new Float32Array(vertices);
}

const vertex = `
attribute vec3 position, normal;
attribute float side;
uniform vec2 tilt;
varying vec3 N, P;
varying float top;
void main(){
  float c=cos(tilt.x),s=sin(tilt.x),u=cos(tilt.y),v=sin(tilt.y);
  mat3 rotation=mat3(c,0.,s,0.,1.,0.,-s,0.,c)*mat3(1.,0.,0.,0.,u,v,0.,-v,u);
  N=rotation*normal;
  P=rotation*position/69.;
  top=side;
  gl_Position=vec4(P.xy,-P.z,1.-P.z*.12);
}`;
const fragment = `
precision highp float;
varying vec3 N, P;
varying float top;
uniform float dark;
void main() {
  vec3 n=normalize(N), r=reflect(normalize(vec3(P.xy*.22,-1.)),n);
  float rim=pow(1.-max(0.,n.z),2.);
  float band=r.x*.8+r.y*.5+P.x*.5-P.y*.4;
  float soft=smoothstep(.18,.55,abs(band+.22));
  vec3 ink=top>0.?vec3(.30,.16,.97):vec3(.07,.33,.95);
  vec3 ice=top>0.?vec3(.79,.72,1.):vec3(.41,.94,1.);
  float light=clamp(.43+P.y*top*.52+P.x*.42+dark*.08,0.,1.);
  vec3 color=mix(ink,ice,light*.88);
  color=mix(color,ink,soft*.58);
  color+=vec3(.33,.34,.43)*pow(max(0.,1.-abs(band+.28)),5.);
  color=mix(color,ink*.47,rim*.88);
  color+=vec3(.33,.63,.98)*smoothstep(.66,.99,rim);
  float edge=smoothstep(.16,.42,1.-n.z);
  color+=mix(.10,1.,edge)*vec3(.88,.9,1.)*pow(max(0.,1.-abs(r.z-.24)),10.);
  color+=mix(.18,1.,edge)*vec3(.48,.53,.62)*pow(max(0.,1.-abs(r.x+r.y*.38+.65)),14.);
  gl_FragColor=vec4(color,1.);
}`;

export function mountMark(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext("webgl", { alpha: true, antialias: true });
  if (!gl) return;
  const program = gl.createProgram();
  const buffer = gl.createBuffer();
  const dispose = () => {
    gl.deleteBuffer(buffer);
    gl.deleteProgram(program);
  };
  if (!program || !buffer) {
    dispose();
    return;
  }
  for (const [kind, source] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ] as const) {
    const shader = gl.createShader(kind);
    if (!shader) {
      dispose();
      return;
    }
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    dispose();
    return;
  }
  gl.useProgram(program);
  const mesh = geometry();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, mesh, gl.STATIC_DRAW);
  for (const [name, count, start] of [
    ["position", 3, 0],
    ["normal", 3, 3],
    ["side", 1, 6],
  ] as const) {
    const at = gl.getAttribLocation(program, name);
    gl.enableVertexAttribArray(at);
    gl.vertexAttribPointer(at, count, gl.FLOAT, false, 28, start * 4);
  }
  const tilt = gl.getUniformLocation(program, "tilt"),
    dark = gl.getUniformLocation(program, "dark");
  gl.enable(gl.DEPTH_TEST);
  return {
    dispose,
    draw(x: number, y: number) {
      const size = Math.min(
        760,
        Math.round(
          canvas.clientWidth *
            Math.min(devicePixelRatio, innerWidth < 700 ? 1.5 : 2),
        ),
      );
      if (canvas.width !== size || canvas.height !== size)
        canvas.width = canvas.height = size;
      gl.viewport(0, 0, size, size);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.uniform2f(tilt, 0.33 + x * 0.31, -0.18 + y * 0.2);
      gl.uniform1f(
        dark,
        document.documentElement.dataset.theme === "dark" ? 1 : 0,
      );
      gl.drawArrays(gl.TRIANGLES, 0, mesh.length / 7);
    },
  };
}
