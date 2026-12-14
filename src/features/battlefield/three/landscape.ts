import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

import { createRng } from "@/features/battlefield/engine/rand";
import type { TerrainModel } from "@/features/battlefield/three/heightfield";

// A tile of stubble and soil. Repeat it at unrelated scales to keep fine
// texture under the camera without a multi-gigapixel terrain map.
export function groundDetail() {
  const size = 256;
  const pixels = new Uint8Array(size * size * 4);
  const random = createRng(0x1164);
  for (let i = 0; i < pixels.length; i += 4) {
    const grain = random() * 155 + random() * 65;
    pixels[i] = grain;
    pixels[i + 1] = random() * 255;
    pixels[i + 2] = random() * 255;
    pixels[i + 3] = 255;
  }
  const map = new THREE.DataTexture(pixels, size, size);
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.wrapT = map.wrapS = THREE.RepeatWrapping;
  map.needsUpdate = true;
  return map;
}

export function soilMaterial(base: THREE.Texture, detail: THREE.Texture, yard: { x: number; y: number }) {
  const material = new THREE.MeshLambertMaterial({ map: base });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.detailMap = { value: detail };
    shader.uniforms.door = { value: new THREE.Vector2(yard.x, yard.y) };
    shader.vertexShader = "varying vec2 soil;\n" + shader.vertexShader.replace(
      "#include <begin_vertex>", "#include <begin_vertex>\nsoil = position.xz;",
    );
    shader.fragmentShader = "varying vec2 soil; uniform sampler2D detailMap; uniform vec2 door;\n" + shader.fragmentShader.replace(
      "#include <map_fragment>",
      `vec2 warp = texture2D(detailMap,soil/4700.0).gb - 0.5;
       vec3 earth = texture2D(map, vMapUv + 0.00041 * warp).rgb;
       float straw = texture2D(detailMap,soil/19.7).r;
       float furrow = texture2D(detailMap,(soil+warp)*vec2(0.0021,0.009)).g;
       float clumps = texture2D(detailMap,soil/923.4).b;
       float field = texture2D(detailMap,soil/7811.7).r;
       diffuseColor.rgb *= earth * (0.21 + 0.51 * straw + 0.26 * furrow + 0.46 * clumps + 0.22 * field);
       diffuseColor.rgb += vec3(.055,.027,.011) * (field-0.45);
       vec2 rows = mat2(.992,-.126,.126,.992)*soil;
       float detail = texture2D(detailMap,soil/4.1).g;
       float strips = texture2D(detailMap,rows*vec2(.00081,.0039)).b;
       float strip = sin(rows.y*5.1 + warp.x + strips*.52);
       float grooves = (1.-smoothstep(.75,4.,fwidth(rows.y)*5.1)) * .155 * strip;
       vec2 coarse = rows*vec2(.000136,.00092)+.00085*warp;
       float track = texture2D(detailMap,coarse).r;
       float sheen = smoothstep(20.,90.,distance(cameraPosition.xz,soil));
       diffuseColor.rgb *= 1.+.47*(track-.46)+sheen*(field-.44)*.65;
       diffuseColor.rgb += vec3(.078,.042,.009)*sheen*max(0.,field-.19);
       // The tall clumps thin out before the overhead map takes over.
       // Resolve the remaining stubble in the soil colour out to the next field.
       float mid = smoothstep(13.,39.,length(vViewPosition))*(1.-smoothstep(62.,161.,length(vViewPosition)));
       float cover = texture2D(detailMap,soil/129.).b;
       diffuseColor.rgb *= 1.+mid*(.81*cover+.35*clumps-.69);
       diffuseColor.rgb *= (.57 + detail*.39 + strips*.43 + grooves)*vec3(.89,.835,.879);
       // The map canvas covers kilometres. Resolve the worn earth and the
       // edge of the walk in world units when close to the front steps.
       vec2 local = soil - door;
       float yardWeight = 1.0 - smoothstep(19.0,29.0,length(local));
       if (yardWeight>0.0) {
         float chips = texture2D(detailMap, soil/4.2).b;
         float edge = abs(local.y) + .34*(clumps-.5) + .34*(straw-.5);
         float track = smoothstep(.92,1.65,edge) + (1.-smoothstep(2.,4.,local.x));
         vec3 lawn = mix(vec3(.089,.073,.034),vec3(.286,.215,.085),clumps);
         vec3 dust = mix(vec3(.168,.096,.047),vec3(.467,.324,.18),.56*chips+.44*straw);
         vec3 yardSoil = mix(dust,lawn,clamp(track,0.,1.)) * (.44 + .48*furrow + .54*straw + .28*chips);
         float foundation = length(max(abs(local)-vec2(3.48,8.26),0.));
         float steps = length(max(abs(local-vec2(4.7,0.))-vec2(1.2,1.55),0.));
         yardSoil *= mix(.275,1.,smoothstep(.0,1.1,min(foundation,steps)));
         diffuseColor.rgb = mix(diffuseColor.rgb,yardSoil,yardWeight);
       }`,
    );
  };
  return material;
}

// Keep a continuous base below the detail grid. Some software GL drivers
// clip large edge triangles at low angles. Staggering the two grids keeps
// the same soil visible underneath. Both use the same world-space UVs.
const STEPS = 112;
const SNAP = 22;

export class NearGround {
  private x = Infinity;
  private z = Infinity;
  private fine = new THREE.PlaneGeometry(1, 1, STEPS, STEPS);
  readonly mesh: THREE.Mesh;

  constructor(
    private terrain: TerrainModel,
    private plane: THREE.PlaneGeometry,
    material: THREE.Material,
  ) {
    this.mesh = new THREE.Mesh(this.fine, material);
    this.mesh.name = "near-soil";
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.renderOrder = -1;
  }

  update(eye: THREE.Vector3) {
    this.mesh.visible = eye.y < this.terrain.elevation(eye.x, eye.z) + 120;
    if (!this.mesh.visible) return;
    const x = Math.round(eye.x / SNAP) * SNAP;
    const z = Math.round(eye.z / SNAP) * SNAP;
    if (x === this.x && z === this.z) return;
    this.x = x;
    this.z = z;
    const { width, height } = this.plane.parameters;
    const { position, uv } = this.fine.attributes;
    // Metre spacing at walking distance, progressively coarser outside.
    const offsets = Array.from({ length: STEPS + 1 }, (_, i) => {
      const d = i - STEPS / 2;
      return d + d*d*d*.00114;
    });
    for (let j = 0; j <= STEPS; j++) {
      for (let i = 0; i <= STEPS; i++) {
        const px = x + offsets[i], pz = z + offsets[j];
        const k = j * (STEPS + 1) + i;
        const edge = Math.min(i, j, STEPS - i, STEPS - j);
        const lift = THREE.MathUtils.smoothstep(edge, 0, 3);
        const y = this.terrain.elevation(px, pz) + .006 - (1 - lift) * 1.5;
        position.setXYZ(k, px, y, pz);
        uv.setXY(k, .5 + px / width, .5 - pz / height);
      }
    }
    position.needsUpdate = uv.needsUpdate = true;
    this.fine.computeVertexNormals();
  }

  dispose() {
    this.fine.dispose();
  }
}

// Recycle a small ring of grass plots as the camera crosses each cell.
// Position and colour derive from the cell, so the scrubber can retrace it.
const PLOT = 12;
const RADIUS = 3;
const TUFTS = 478;
const CELLS = RADIUS * 2 + 1;

export class Meadow {
  readonly mesh: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshLambertMaterial>;
  private wind = { value: 0 };
  private centerX = Infinity;
  private centerZ = Infinity;
  private cells = new Int32Array(CELLS * CELLS).fill(-1);
  private matrix = new THREE.Matrix4();
  private color = new THREE.Color();

  constructor(private terrain: TerrainModel, private isOpen: (x: number, z: number) => boolean, stubble?: THREE.Texture) {
    let geometry: THREE.BufferGeometry;
    if (stubble) {
      const a = new THREE.PlaneGeometry(1.13, .64, 1, 2).translate(0, .296, 0);
      const b = a.clone().rotateY(1.47).translate(.18, -.044, .1);
      geometry = mergeGeometries([a, b]);
      a.dispose();
      b.dispose();
      const colors: number[] = [];
      for (let i = 0; i < geometry.attributes.position.count; i++) {
        const h = geometry.attributes.position.getY(i);
        colors.push(.55 + 2.07*h, .385 + 1.86*h, .28 + 1.63*h);
      }
      geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
    } else {
      geometry = new THREE.BufferGeometry();
      // Geometry-only fallback for offline texture failures.
      const positions: number[] = [], colors: number[] = [];
      const random = createRng(742);
      for (let i = 0; i < 16; i++) {
        const x = random() * .7 - .35, z = random() * .7 - .35;
        positions.push(x-.014,-.1,z, x+.017,-.1,z, x+random()*.32-.12,.16+random()*.37,z+.08);
        colors.push(.06,.04,.018, .105,.066,.032, .67,.52,.24);
      }
      geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
      geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
      geometry.computeVertexNormals();
    }
    const material = new THREE.MeshLambertMaterial({
      map: stubble ?? null, vertexColors: true, side: THREE.DoubleSide,
      alphaTest: stubble ? .28 : 0, alphaToCoverage: !!stubble,
    });
    material.onBeforeCompile = (shader) => {
      shader.uniforms.wind = this.wind;
      shader.vertexShader = "uniform float wind;\n" + shader.vertexShader.replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
         vec3 foot = instanceMatrix[3].xyz;
         float range = distance(cameraPosition, foot);
         transformed.y *= 1.0 - smoothstep(10.0, 36.0, range);
         if (range > 36.) transformed = vec3(0.);
         transformed.x += max(0.0, transformed.y) * 0.18 * sin(foot.x * .71 + foot.z * .58 + wind);`,
      );
      // Light the stems consistently from both sides of the thin patch.
      if (stubble) shader.fragmentShader = shader.fragmentShader.replace(
        "#include <alphatest_fragment>",
        `diffuseColor.a *= 1. - smoothstep(9.,35.,length(vViewPosition));
         #include <alphatest_fragment>`,
      ).replace(
        "#include <normal_fragment_begin>",
        `#include <normal_fragment_begin>
         normal = normalize(mat3(viewMatrix) * vec3(0.,1.,0.));`,
      );
    };
    this.mesh = new THREE.InstancedMesh(geometry, material, CELLS * CELLS * TUFTS);
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    this.mesh.name = "meadow";
  }

  update(eye: THREE.Vector3, dtMs: number) {
    this.wind.value += dtMs * 0.00135;
    this.mesh.visible = eye.y < this.terrain.elevation(eye.x, eye.z) + 30;
    if (!this.mesh.visible) return;
    const cx = Math.floor(eye.x / PLOT), cz = Math.floor(eye.z / PLOT);
    if (cx === this.centerX && cz === this.centerZ) return;
    this.centerX = cx;
    this.centerZ = cz;
    for (let x = cx - RADIUS; x <= cx + RADIUS; x++) {
      for (let z = cz - RADIUS; z <= cz + RADIUS; z++) {
        const slot = ((x % CELLS + CELLS) % CELLS) * CELLS + ((z % CELLS + CELLS) % CELLS);
        const key = (x + 8192) * 16384 + z + 8192;
        if (this.cells[slot] === key) continue;
        this.cells[slot] = key;
        const rng = createRng(key);
        for (let k = 0; k < TUFTS; k++) {
          const px = (x + rng()) * PLOT, pz = (z + rng()) * PLOT;
          const py = this.terrain.elevation(px, pz);
          const band = Math.sin(px * .84 + pz * .43) + .6 * Math.sin(px * .29 - pz * 1.44);
          const open = this.isOpen(px, pz);
          const scale = (.55 + rng() * .65) * (1 + band * .245);
          this.matrix.makeRotationY(rng() * 6.28);
          this.matrix.elements[5] = scale;
          this.matrix.setPosition(px, open ? py - .009 : py - 2, pz);
          const index = slot * TUFTS + k;
          this.mesh.setMatrixAt(index, this.matrix);
          this.mesh.setColorAt(index, this.color.setRGB(1 + .18*band, 1.04, .95 - .13*band).multiplyScalar(.42+rng()*.94));
        }
      }
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.mesh.dispose();
  }
}

// A patch of curled leaves catches the last light under each tree.
// Batch the whole yard into a single mesh with one deterministic seed.
export function fallenLeaves(terrain: TerrainModel, x: number, z: number) {
  const rng = createRng(0x114c);
  const color = new THREE.Color();
  const palette = [0x795134, 0x9e632d, 0x82452a, 0xb48442, 0x62432b, 0xdec17d];
  const vertices: number[] = [], pigments: number[] = [];
  for (let i = 0; i < 3900; i++) {
    const side = i % 2 ? -1 : 1;
    const theta = rng() * Math.PI * 2;
    const radius = 0.45 + rng() * 10.3;
    const px = (side > 0 ? 9 : 11) + radius * Math.cos(theta);
    const pz = (side > 0 ? 11.8 : -7.1) + radius * Math.sin(theta);
    if (px < 4.02 || (Math.abs(pz) < 1 && rng() < 0.74)) continue;
    const y = terrain.elevation(x + px, z + pz) + .013;
    const angle = rng() * 6.28, length = .041 + rng() * .087;
    const u = Math.cos(angle) * length, v = Math.sin(angle) * length;
    const fold = .007 + .046 * rng();
    vertices.push(px-u,y+fold,pz-v, px+v*.5,y,pz-u*.5, px+u,y+.007,pz+v,
      px-u,y+fold,pz-v, px+u,y+.007,pz+v, px-v*.53,y+fold,pz+u*.53);
    color.setHex(palette[Math.floor(rng() * palette.length)]);
    for (let k=0; k<6; k++) {
      const shade = k < 3 ? .74 : 1.09;
      pigments.push(color.r*shade, color.g*shade, color.b*shade);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(pigments, 3));
  geo.computeVertexNormals();
  return geo;
}

// Material boundaries follow the pigments exported by Blender. All texture
// coordinates remain in metres on the building, including when orbiting.
export function carterMaterial(daylight: { value: number }) {
  const material = new THREE.MeshLambertMaterial({ vertexColors: true });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.houseDaylight = daylight;
    const vars = "varying vec3 wallPoint; varying vec3 wallNormal;\n";
    shader.vertexShader = vars + shader.vertexShader.replace(
      "#include <begin_vertex>",
      "#include <begin_vertex>\n wallPoint = position; wallNormal = normal;",
    );
    shader.fragmentShader = vars + `
      uniform float houseDaylight;
      float tileTint(vec2 address) {
        vec3 q = fract(address.xyx * vec3(.1311, .1037, .0973));
        q += dot(q, q.yzx + 33.33);
        return fract((q.x + q.y) * q.z);
      }
    ` + shader.fragmentShader.replace(
      "#include <color_fragment>",
      `#include <color_fragment>
       bool brick = diffuseColor.r > diffuseColor.g * 2.4 && diffuseColor.r > 0.15;
       bool stone = abs(diffuseColor.r - 0.314) < .018 && diffuseColor.g > .2;
       bool glazing = diffuseColor.b > diffuseColor.r * 1.7;
       float along = abs(wallNormal.x) > 0.5 ? wallPoint.z : wallPoint.x;
       vec2 face = vec2(along,wallPoint.y);
       if ((brick || stone) && abs(wallNormal.y)<.5) {
         vec2 p = face / (brick ? vec2(.216,.078) : vec2(.57,.259));
         p.x += .5 * mod(floor(p.y), 2.);
         float hue = tileTint(floor(p));
         vec2 edge = min(fract(p), 1.0-fract(p));
         vec2 size = fwidth(p);
         vec2 mask = smoothstep(vec2(.012,.037) - size*.5, vec2(.024,.066) + size*.5, edge);
         float detail = 1. - smoothstep(.41,1.6,size.y);
         vec3 course = diffuseColor.rgb * (.64 + .62*hue);
         vec3 mortar = brick ? vec3(.465,.35,.264) : vec3(.125,.103,.078);
         diffuseColor.rgb = mix(diffuseColor.rgb, mix(mortar,course,mask.x*mask.y), detail);
       }
       // Cedar shakes overlap in courses, with staggered joints.
       if (wallPoint.y>4.9 && wallNormal.y>.57 && wallNormal.y<.98 && diffuseColor.r<.25) {
         vec2 plank = wallPoint.xz / vec2(.154,.174);
         plank.x += floor(plank.y) * .371;
         float detail = 1.0 - smoothstep(.44,1.25,fwidth(plank.x));
         float joint = smoothstep(.02,.13,fract(plank.x));
         float wood = tileTint(floor(plank)) * .56 + .81;
         diffuseColor.rgb *= mix(1.,wood*(.65+.35*joint),detail);
       }
       if (glazing) {
         vec2 pane = floor((face-vec2(0.,2.58))/vec2(.38,.465));
         float reflection = smoothstep(2.45,3.81,wallPoint.y + .32 * tileTint(pane));
         diffuseColor.rgb = mix(vec3(.027,.033,.039),vec3(.265,.362,.464),reflection);
         diffuseColor.rgb *= .66 + .42*tileTint(pane);
       }
       // Cool reflected sky reveals the shaded front. Let the scene's
       // lanterns take over at dusk, with contact shade below the eaves.
       float edgeShade = mix(.52,1.,smoothstep(0.,.69,wallPoint.y));
       if (brick && wallPoint.y < 4.97 && abs(wallPoint.z)>3.4)
         edgeShade *= mix(.54,1.,smoothstep(0.,.64,4.97-wallPoint.y));
       if (brick && wallPoint.z>3.44 && wallPoint.y<4.6) {
         vec2 window = abs(vec2(abs(wallPoint.x)-4.72,wallPoint.y-2.57));
         float frame = length(max(vec2(0.),window-vec2(1.1,1.06)));
         float door = length(max(vec2(0.),abs(face-vec2(0.,2.1))-vec2(1.36,1.22)));
         edgeShade *= mix(.37,1.,smoothstep(.0,.35,min(frame,door)));
       }
       diffuseColor.rgb *= edgeShade;
       totalEmissiveRadiance += diffuseColor.rgb * vec3(.206,.246,.288) * houseDaylight;`,
    );
  };
  return material;
}
