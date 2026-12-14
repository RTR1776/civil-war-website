import * as THREE from "three";

// The Blender source writes one scalar per vertex. Distinct parts let the
// hands pass the canteen and the bridle move with the horse's head even
// where they overlap. The same pose runs in the colour and shadow passes.
const attributes = /* glsl */ `
attribute float _part;
attribute vec4 gait; // stride phase, travel, clothing seed, build seed
mat2 turn(float a) {
  float c = cos(a), s = sin(a);
  return mat2(c,s,-s,c);
}
`;

const face = /* glsl */ `
  float side = sign(position.z);
  float stepAngle = gait.x;
  float travel = gait.y;
  float sway = sin(stepAngle) * travel;
  float wool = gait.z;
  float build = gait.w;
  float kit = fract(build * 8.173);
  float hat = fract(wool * 9.61);
  bool head = (_part >= 4. && _part <= 6.) || _part == 17.;
  if (_part == 6.) {
    transformed.xz = vec2(.058,0.) + (position.xz-vec2(.058,0.)) * (.69+.46*hat);
    transformed.y += (.7-hat)*.15*position.z;
  }
  if (_part == 17.) {
    transformed.y += (1.-kit)*.055;
    transformed.x -= .023*(1.-kit);
  }
  if (head) {
    float chin = 1.545 + seat;
    transformed.xz = turn((build-.5)*.61 + .056*sway)*(transformed.xz-vec2(.051,0.))+vec2(.051,0.);
    transformed.xy = turn((wool-.62)*.25)*(transformed.xy-vec2(.051,chin))+vec2(.051,chin);
  }
`;

const infantry = /* glsl */ `
  float bounce = (.016 - .016*cos(2.*stepAngle))*travel;
  if (_part == 2.) {
    // Bend about the knee while the trailing foot lifts. The sole stays
    // level during the plant, with a little toe-down on the return.
    float stride = sway * side;
    float lift = max(0., side*cos(stepAngle))*travel;
    float knee = smoothstep(.055,.44,position.y) * (1.-smoothstep(.52,.86,position.y));
    float shin = 1.-smoothstep(.15,.53,position.y);
    float reach = 1.-smoothstep(.04,.87,position.y);
    transformed.x += (.265*stride + .044*side*(1.-travel))*reach + .135*lift*knee;
    transformed.y += lift*(.123*shin + .048*knee - .29*position.x) + bounce*(1.-reach);
  } else {
    if (_part == 1.) {
      vec2 shoulder = vec2(.032,1.401);
      transformed.xy = turn(-side*sway*.39 + (kit-.36)*.31)*(transformed.xy-shoulder)+shoulder;
    }
    if (_part == 3.) {
      float hem = 1. - smoothstep(.7,1.,position.y);
      transformed.x += hem*(.067*side*sway - .03*build);
      transformed.y += hem*(kit-.34)*.19;
    }
    if (_part == 7. || _part == 8.) {
      // Light marching order, pack only, or a tied blanket roll.
      if (kit < .26 || (_part == 8. && kit < .44)) transformed = vec3(0.,1.23,0.);
      else {
        transformed.y += .014*sway + .037*(build-.5);
        transformed.z += .022*(wool-.5);
      }
    }
    if (_part == 9.) transformed.x -= side*sway*.042;
    transformed.x += (position.y-.93)*(.174*build + .043*travel);
    transformed.z += .037*sway;
    transformed.y += bounce;
  }
`;

const cavalry = /* glsl */ `
  bool fore = _part == 12.;
  float trot = sin(2.*stepAngle)*.034*travel;
  if (fore || _part == 13.) {
    // Four-beat walk. The hock folds back and the carpus folds forward.
    float beat = stepAngle + (fore ? 1.571 : 0.);
    float hoof = 1.-smoothstep(.05,1.19,position.y);
    float lift = max(0.,cos(beat)*side)*travel;
    float joint = smoothstep(.11,.54,position.y)*(1.-smoothstep(.66,1.13,position.y));
    transformed.x += hoof * (.382*sin(beat)*side*travel) + joint * (fore ? .227 : -.14)*lift;
    transformed.y += hoof*lift*.184 + (1.-hoof)*trot;
  } else {
    if (_part == 11. || _part == 16.) {
      float blend = _part == 11. ? smoothstep(1.36,1.82,position.y) : smoothstep(.47,1.32,position.x);
      vec2 base = vec2(.62,1.52);
      transformed.xy = base+turn(blend*(.083*sway+.39*(hat-.57)))*(transformed.xy-base);
      transformed.z += blend*(build-.5)*.15;
    }
    if (_part == 14.) {
      transformed.z += (1.5-position.y)*(.15*sway + .24*(kit-.5));
      transformed.x -= (.12+build*.19)*(1.-smoothstep(.31,1.39,position.y));
    }
    if (_part < 10. || _part == 17.) {
      transformed.x += (position.y-1.55)*(.063*(build-.5)+.047*sway);
      transformed.y += trot*.39;
    }
    transformed.y += trot;
  }
`;

const pigment = /* glsl */ `
  vec3 tint = mix(vec3(.56,.52,.49),vec3(1.23,1.31,1.37),wool);
  if (_part == 1. || _part == 3.) {
    if (abs(color.r-color.g)<.069 && color.r>.12)
      tint = mix(vec3(.53,.67,.89),vec3(1.41,1.05,.7),smoothstep(.12,.93,wool))*(.68+.66*kit);
    else if (color.b>color.r) tint = vec3(.81,.89,1.12)*(.71+.64*wool);
    else tint = vec3(.73+.49*build);
  } else if (_part == 2.) {
    tint = mix(vec3(.44,.46,.53),vec3(1.36,1.36,1.26),kit);
  } else if (_part == 5. || _part == 6.) {
    tint = vec3(.39+1.64*hat);
  } else if (_part == 8.) {
    tint = mix(vec3(.29,.37,.53),vec3(1.44,1.26,.98),fract(wool*3.728));
  } else if (_part >= 10. && _part <= 13.) {
    float bay = fract(build*5.587);
    tint = mix(vec3(.27,.25,.27),vec3(1.21,1.15,1.23),bay);
    if (bay < .175) tint = vec3(.18,.24,.34);
    if (bay > .91 && color.r>.2) tint = vec3(1.09,3.15,7.76);
    if (position.y < .17+.12*build && position.y>.105 && side>0. && wool<.52)
      tint = vec3(4.3,8.,10.);
  }
  // Contact shading under the brim, satchel and coat sleeve.
  float crease = 1.;
  if (_part == 4.) crease = 1.-.52*smoothstep(1.628+seat,1.715+seat,position.y);
  if (_part == 2.) crease = 1.-.55*smoothstep(.5,.79,position.y);
  if (_part == 7.) crease = .96-.41*smoothstep(1.29,1.418,position.y);
  vColor.rgb *= tint * crease;
  clothPoint = position;
  if (_part == 10. || _part == 11. || _part == 12. || _part == 13.) {
    float belly = smoothstep(.745,1.238,position.y);
    vColor.rgb *= mix(.67,1.,belly);
  }
`;

export function figureMaterial(mounted: boolean, depth: boolean) {
  const mat = depth
    ? new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking })
    : new THREE.MeshLambertMaterial({ vertexColors: true });
  mat.customProgramCacheKey = () => `field-${mounted}-${depth}`;
  mat.onBeforeCompile = (shader) => {
    const varying = "varying vec3 clothPoint;\n";
    shader.vertexShader = attributes + (depth ? "" : varying) + shader.vertexShader.replace(
      "#include <begin_vertex>",
      "#include <begin_vertex>\n" + (mounted ? "float seat=.56;" : "float seat=0.;")
        + face + (mounted ? cavalry : infantry) + (depth ? "" : pigment),
    );
    if (depth) return;
    shader.fragmentShader = varying + shader.fragmentShader.replace(
      "#include <color_fragment>",
      `#include <color_fragment>
       vec3 cell = floor(clothPoint * 145.);
       vec3 fibers = fract(cell * vec3(.1031,.1043,.0973));
       fibers += dot(fibers,fibers.yzx+33.33);
       float fleck = fract((fibers.x+fibers.y)*fibers.z);
       float visible = 1.-smoothstep(.005,.018,length(fwidth(clothPoint)));
       vec3 grain = sin(clothPoint*vec3(25.1,38.7,35.2)+sin(clothPoint.zxy*16.));
       diffuseColor.rgb *= .99 + (fleck-.5)*.37*visible + .092*grain.x*grain.y*grain.z;`,
    ).replace(
      "#include <opaque_fragment>",
      `#if NUM_DIR_LIGHTS > 0
         // Low sunlight scattered by the nap at grazing angles.
         float rim = pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),3.);
         float sun = max(dot(normal,directionalLights[0].direction),0.);
         outgoingLight += directionalLights[0].color * rim * (.003+.042*sun);
       #endif
       #include <opaque_fragment>`,
    );
  };
  return mat;
}

// Low dust stirred behind moving feet. The centre and noise phase come
// from the formation clock, so a scrub leaves no stale trails on the map.
export function dustMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { drift: { value: 0 }, light: { value: 1 } },
    vertexShader: /* glsl */ `
      uniform float drift;
      varying vec2 p;
      varying vec2 grain;
      varying float strength;
      void main() {
        vec4 centre = modelViewMatrix * vec4(instanceMatrix[3].xyz,1.);
        p = position.xy;
        vec2 size = vec2(instanceMatrix[0].x,instanceMatrix[1].y);
        centre.xy += p*size;
        grain = p*vec2(1.9,1.2) + vec2(instanceMatrix[2].z+drift,drift*.28);
        strength = smoothstep(1.6,6.8,-centre.z) * (1.-smoothstep(86.,165.,-centre.z));
        gl_Position = projectionMatrix*centre;
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 p;
      varying vec2 grain;
      varying float strength;
      uniform float light;
      float hash(vec2 v) {
        vec3 a = fract(v.xyx * vec3(.1031,.103,.0973));
        a += dot(a,a.yzx+33.33);
        return fract((a.x+a.y)*a.z);
      }
      float noise(vec2 v) {
        vec2 i=floor(v), d=smoothstep(0.,1.,fract(v));
        return mix(mix(hash(i),hash(i+vec2(1,0)),d.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1)),d.x),d.y);
      }
      void main() {
        float cloud = .27+.61*noise(grain)+.36*noise(grain*3.9);
        float edge = max(0.,1.-dot(p,p));
        gl_FragColor = vec4(vec3(.89,.718,.491),strength*light*edge*edge*cloud*.184);
      }`,
  });
}
