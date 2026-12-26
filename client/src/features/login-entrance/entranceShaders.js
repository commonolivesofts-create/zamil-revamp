// Camera projection mapping: every surface takes its colour from the photograph and the
// path-traced views, projected back onto the geometry from where each was taken. A depth
// map per view keeps a projection from landing on surfaces that view could not see.
import { DISPLAY } from './entranceSpace.js'

// The mirror pass draws the scene upside down below the floor plane (uMirror = -1) while
// every lookup keeps using the true position.
const place = /* glsl */ `
uniform float uMirror;
vec4 place(vec4 world) {
  return projectionMatrix * viewMatrix * vec4(world.x, world.y * uMirror, world.z, 1.0);
}
`

// Four of the views are bound at a time, in slots: 0 and 1 are the two the visitor is between, 2
// is the one before them and 3 the one after.
export const SLOTS = 4
const each = (count, render) => Array.from({ length: count }, (_, i) => render(i)).join('\n')

const uniforms = /* glsl */ `
uniform sampler2D uPhoto;
uniform mat4 uPhotoMatrix;
uniform mat4 uViewMatrix[${SLOTS}];
uniform vec3 uViewOrigin[${SLOTS}];
uniform float uViewWeight[2];
uniform float uViewNearness[${SLOTS}];
uniform float uViewEdge[${SLOTS}]; // 0 for the photograph, which has no edge to hide
uniform float uAtPhoto;
${each(SLOTS, (i) => `uniform sampler2D uView${i};\nuniform highp sampler2DShadow uDepth${i};`)}
`

// How far to pull a point towards the view before asking whether the view saw it. One depth texel
// spans more of a surface the further and the more edge-on it is, so the allowance follows both:
// a fixed one would let distant views see behind kerbs and posts.
const projection = /* glsl */ `
vec3 projectInto(int i, vec3 position, vec3 normal) {
  vec3 toView = uViewOrigin[i] - position;
  float range = length(toView);
  toView /= range;
  float allowance = 0.012 + range * 0.003 / max(abs(dot(toView, normal)), 0.03);
  vec4 clip = uViewMatrix[i] * vec4(position + toView * min(allowance, range * 0.5), 1.0);
  return clip.w <= 0.0 ? vec3(-1.0) : clip.xyz / clip.w * 0.5 + 0.5;
}
float insideFrame(int i, vec2 uv) {
  vec2 edge = smoothstep(vec2(0.0), vec2(0.03), uv) * smoothstep(vec2(0.0), vec2(0.03), 1.0 - uv);
  return mix(1.0, edge.x * edge.y, uViewEdge[i]);
}
vec2 imageUv(int i, vec3 position) {
  vec4 clip = uViewMatrix[i] * vec4(position, 1.0);
  return clip.xy / clip.w * 0.5 + 0.5;
}
${each(
  SLOTS,
  // With textureLod Direct3D still derives a gradient, which rules out real branches and loops.
  (i) => /* glsl */ `float seenFrom${i}(vec3 position, vec3 normal) {
  vec3 p = projectInto(${i}, position, normal);
  return p.x < 0.0 ? 0.0 : textureGrad(uDepth${i}, p, vec2(0.0), vec2(0.0)) * insideFrame(${i}, p.xy);
}`,
)}
`

// Light from the lobby display, a glowing rectangle facing the doors. It is treated as a small
// source at the nearest part of the rectangle, softened by its size, so it falls off across floor,
// ceiling, walls, posts and doors much as the real one would.
const displayLight = /* glsl */ `
uniform vec3 uDisplayLight;
uniform vec2 uDisplaySize;
const vec3 DISPLAY_CENTRE = vec3(${DISPLAY.centreX.toFixed(3)}, ${DISPLAY.centreHeight.toFixed(3)}, ${(-DISPLAY.y).toFixed(3)});
vec3 fromDisplay(vec3 position, vec3 normal) {
  vec3 toLight = DISPLAY_CENTRE - position;
  toLight.xy -= clamp(toLight.xy, -uDisplaySize * 0.32, uDisplaySize * 0.32);
  float squared = dot(toLight, toLight);
  float size = uDisplaySize.x * uDisplaySize.y;
  float faces = max(dot(normal, toLight), 0.0) * max(-toLight.z, 0.0);
  // The vestibule holds the light; a little spills onto the paving through the glass front.
  float within = clamp((4.5 - position.z) / 4.5, 0.0, 1.0) * clamp((3.6 - abs(position.x)) / 1.2, 0.0, 1.0);
  return uDisplayLight * (size * faces * within / (squared * (3.1416 * squared + size)));
}
// The display as polished metal reflects it: a soft-edged patch of its overall colour.
vec3 mirroredDisplay(vec3 origin, vec3 direction, float soft) {
  if (direction.z >= -1e-3 || origin.z < DISPLAY_CENTRE.z) return vec3(0.0);
  vec3 hit = origin + direction * (DISPLAY_CENTRE.z - origin.z) / direction.z;
  vec2 inside = smoothstep(vec2(soft), vec2(-soft), abs(hit.xy - DISPLAY_CENTRE.xy) - uDisplaySize * 0.5);
  return uDisplayLight * 0.4 * inside.x * inside.y * smoothstep(6.0, 0.0, origin.z);
}
`

export const surfaceVertex = /* glsl */ `
${place}
invariant gl_Position;
out vec3 vPosition;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vPosition = world.xyz;
  gl_Position = place(world);
}
`

// Polished and wet floors. The rendered views hold matte floors; the shine is a real mirror
// image drawn every frame, so it stays joined to what it reflects as the camera moves.
const floors = /* glsl */ `
uniform sampler2D uReflection;
uniform vec2 uResolution;
uniform vec3 uCamera;
uniform float uPhotoWeight;
float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.0), f.x), f.y);
}
vec3 shine(vec3 matte, vec3 position) {
  float inward = -position.z;
  bool lobby = (abs(position.x) < 2.34 && inward > 0.0) || inward > 6.2;
  bool road = inward < -2.05;
  float grazing = 1.0 - clamp(normalize(uCamera - position).y, 0.0, 1.0);
  float strength;
  float roughness;
  if (lobby) {
    strength = 0.07 + 0.45 * pow(grazing, 5.0);
    roughness = 0.35;
  } else if (road) {
    // Rain-wet asphalt: smooth puddles between coarser, drier patches.
    float wet = smoothstep(0.35, 0.7, noise(position.xz * 0.55) * 0.65 + noise(position.xz * 1.9) * 0.35);
    strength = (0.13 + 0.72 * pow(grazing, 2.6)) * mix(0.6, 1.0, wet);
    roughness = mix(1.0, 0.45, wet);
  } else {
    strength = 0.02 + 0.22 * pow(grazing, 4.0);
    roughness = 1.0;
  }
  vec2 uv = gl_FragCoord.xy / uResolution;
  uv.x += (noise(position.xz * 9.0) - 0.5) * 0.004 * roughness;
  // Rough ground stretches a reflection towards the viewer rather than blurring it evenly.
  vec3 mirror = vec3(0.0);
  for (int i = -2; i <= 2; i++) {
    float spread = float(i) * 0.011 * roughness;
    mirror += textureLod(uReflection, uv + vec2(0.0, spread), roughness * 2.2).rgb * (i == 0 ? 0.3 : abs(i) == 1 ? 0.22 : 0.13);
  }
  return mix(matte, mirror, strength * (1.0 - uPhotoWeight));
}
`

// The two views in use are read first. Where they cannot see a surface it borrows from the
// others, and what stood behind something in every view is continued from the same surface
// beside it. Each step takes over gradually, so none of them leaves an outline.
export const surfaceFragment = /* glsl */ `
precision highp float;
in vec3 vPosition;
out vec4 outColor;
${uniforms}
${projection}
#ifndef MIRROR
const float LAMP_HEIGHT = 3.94;
const vec3 LAMP = vec3(1.0, 0.98, 0.94);
${floors}
${displayLight}
// What stood behind something in every view lies in its shadow, and the shadow ends further from
// the view or to either side of it. Looking back towards the view would find the obstacle itself.
// A point that hangs in front of the surface behind it is still seen when pushed away from the
// view; it is not part of this surface and does not count.
vec3 continued(vec3 position, vec3 normal, vec3 otherwise) {
  vec3 away = position - mix(uViewOrigin[0], uViewOrigin[1], uViewWeight[1]);
  away = normalize(away - normal * dot(away, normal) + 1e-4);
  vec3 side = cross(normal, away);
  vec4 sum = vec4(0.0);
  for (int k = 0; k < 6; k++) {
    float reach = k < 3 ? 0.12 : 0.45;
    vec3 point = position + (k % 3 == 0 ? away : k % 3 == 1 ? side : -side) * reach;
    ${each(
      2,
      (i) => /* glsl */ `float seen${i} = seenFrom${i}(point, normal);
    if (seen${i} > 0.0) {
      seen${i} *= 1.0 - seenFrom${i}(point + (point - uViewOrigin[${i}]) * 0.07, normal);
      seen${i} *= uViewNearness[${i}] / (reach * reach);
      sum += vec4(textureLod(uView${i}, imageUv(${i}, point), 0.0).rgb, 1.0) * seen${i};
    }`,
    )}
    if (k == 2 && sum.a > 0.3) break;
  }
  vec3 beside = sum.rgb / max(sum.a, 1e-6);
  // Another view that finds something bright here, a light strip or a lit edge, is telling the
  // truth; on the narrow flanks of slats and posts it only caught what shines past them.
  float lit = smoothstep(0.08, 0.25, otherwise.g - beside.g) * step(abs(normal.x), 0.5);
  return mix(otherwise, beside, smoothstep(0.0, 0.05, sum.a) * (1.0 - lit));
}
#endif
// The photographed kerb bears towards the building by 11 cm a metre while the modelled one runs
// straight. As the photograph gives way, its ground is eased across so the two kerbs meet
// instead of showing side by side.
vec3 onPhotographedKerb(vec3 position) {
  if (uViewEdge[0] > 0.0 || position.y > 0.6) return position; // not the photograph, or not ground
  float inward = -position.z;
  float near = smoothstep(-7.0, -2.05, inward) * (1.0 - clamp((inward + 1.75) / 3.0, 0.0, 1.0));
  float eased = 1.0 - smoothstep(0.55, 1.0, uViewWeight[0]);
  position.z -= 0.113 * max(position.x - 2.4, 0.0) * near * eased;
  return position;
}
void main() {
  #ifdef MIRROR
  if (vPosition.y < 0.012) discard; // the floor itself is the mirror
  #endif
  // The glazed hall right of the entrance and the wall carrying the company sign exist only
  // in the photograph.
  float photoOnly = max(
    smoothstep(5.2, 5.29, vPosition.x),
    step(1.2, vPosition.x) * step(6.47, vPosition.y)
  ) * step(vPosition.z, -4.65) * step(0.05, vPosition.y);
  vec4 photoClip = uPhotoMatrix * vec4(vPosition, 1.0);
  vec2 photoUv = photoClip.xy / photoClip.w * 0.5 + 0.5;
  vec2 photoDx = dFdx(photoUv);
  vec2 photoDy = dFdy(photoUv);
  vec3 normal = normalize(cross(dFdx(vPosition), dFdy(vPosition)));
  vec3 colour = vec3(0.0);
  if (photoOnly < 1.0) {
    vec3 colour0 = texture(uView0, imageUv(0, onPhotographedKerb(vPosition))).rgb;
    vec3 colour1 = texture(uView1, imageUv(1, vPosition)).rgb;
    // Standing where the photograph was taken, everything in sight is in it.
    float weight0 = uViewWeight[0] * max(seenFrom0(vPosition, normal), uAtPhoto);
    float weight1 = uViewWeight[1] * seenFrom1(vPosition, normal);
    float total = weight0 + weight1;
    float sure = smoothstep(0.0, 0.1, total);
    colour = (colour0 * weight0 + colour1 * weight1) / max(total, 1e-6);
    if (sure < 1.0) {
      vec3 other = colour0 * uViewWeight[0] + colour1 * uViewWeight[1];
      float weight2 = seenFrom2(vPosition, normal) * uViewNearness[2];
      float weight3 = seenFrom3(vPosition, normal) * uViewNearness[3];
      if (weight2 + weight3 > 0.0) {
        other = textureLod(uView2, imageUv(2, vPosition), 0.0).rgb * weight2;
        other += textureLod(uView3, imageUv(3, vPosition), 0.0).rgb * weight3;
        other /= weight2 + weight3;
      }
      #ifndef MIRROR
      // A view from much further back does not count as seeing a surface well.
      float known = smoothstep(0.001, 0.008, weight2 + weight3);
      // Unless the surface merely lies outside the picture of both nearer views.
      float framed = max(insideFrame(0, imageUv(0, vPosition)), insideFrame(1, imageUv(1, vPosition)));
      known = max(known, (1.0 - framed) * smoothstep(0.0, 1e-5, weight2 + weight3));
      if (known < 1.0) other = mix(continued(vPosition, normal, other), other, known);
      // The ceiling lamps hang a centimetre proud of a ceiling that has nothing like them beside.
      if (abs(vPosition.y - LAMP_HEIGHT) < 0.003 && abs(vPosition.x) < 2.2 && normal.y * normal.y > 0.9) other = LAMP;
      #endif
      colour = mix(other, colour, sure);
    }
  }
  if (photoOnly > 0.0) {
    colour = mix(colour, textureGrad(uPhoto, photoUv, photoDx, photoDy).rgb, photoOnly);
  }
  #ifndef MIRROR
  // The display's light ends at the vestibule, so the rest of the picture skips the sum.
  if (uDisplayLight.g > 0.0 && vPosition.z < 4.5 && abs(vPosition.x) < 3.6) {
    if (dot(normal, uCamera - vPosition) < 0.0) normal = -normal;
    colour += colour * (1.0 - colour) * fromDisplay(vPosition, normal); // eases off towards white
  }
  // The wall behind catches the light that leaks around the display's edge.
  if (uDisplayLight.g > 0.0 && vPosition.z < DISPLAY_CENTRE.z && abs(vPosition.x) < 2.3) {
    vec2 beyond = max(abs(vPosition.xy - DISPLAY_CENTRE.xy) - vec2(2.13, 1.2), 0.0);
    colour += uDisplayLight * 0.012 * exp(-length(beyond) * 3.5);
  }
  if (vPosition.y < 0.012) colour = shine(colour, vPosition);
  #endif
  outColor = vec4(colour, 1.0);
}
`

export const backdropFragment = /* glsl */ `
precision highp float;
in vec3 vPosition;
out vec4 outColor;
uniform sampler2D uPhoto;
uniform mat4 uPhotoMatrix;
void main() {
  vec4 clip = uPhotoMatrix * vec4(vPosition, 1.0);
  outColor = vec4(texture(uPhoto, clip.xy / clip.w * 0.5 + 0.5).rgb, 1.0);
}
`

// What the glass and metal mirror is the photograph itself: its forecourt, planting, lit
// parking canopies and sunset, unrolled around the entrance at a finite distance so it slides
// across the panes as the visitor moves. Towards the building it is the dimmer facade.
const environment = /* glsl */ `
uniform sampler2D uPhoto;
uniform vec3 uCamera;
const float SPAN = 0.40; // radians covered by the strip of photograph before it folds back
vec3 reflected(vec3 origin, vec3 direction, float blur) {
  const float radius = 38.0;
  float b = dot(origin, direction);
  vec3 d = normalize(origin + direction * (sqrt(max(b * b - dot(origin, origin) + radius * radius, 0.0)) - b));
  float turn = atan(d.x, d.z) / SPAN + 0.28;
  float rise = d.y / max(length(d.xz), 1e-3);
  float fold = 1.0 - abs(mod(turn, 2.0) - 1.0);
  // Strip: photograph x 6 to 372 of 1672; its horizon is at y 732 of 941.
  vec2 uv = vec2(mix(0.0036, 0.2225, fold), clamp(1.0 - (732.0 - rise * 1050.0) / 941.0, 0.03, 0.985));
  float detail = log2(max(max(fwidth(turn) * 549.0, fwidth(rise) * 1575.0), 1.0));
  vec3 forecourt = textureLod(uPhoto, uv, max(blur, min(detail, 5.0))).rgb;
  // Its window hall: photograph x 900 to 1480.
  vec2 hall = vec2(mix(0.538, 0.885, fold), clamp(1.0 - (735.0 - rise * 1000.0) / 941.0, 0.16, 0.6));
  vec3 facade = textureLod(uPhoto, hall, max(blur, min(detail, 5.0))).rgb * vec3(0.62, 0.68, 0.62) + 0.015;
  return mix(forecourt, facade, smoothstep(-0.05, 0.25, -d.z));
}
`

export const glassVertex = /* glsl */ `
${place}
out vec3 vPosition;
out vec3 vNormal;
out vec2 vPane;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vPosition = world.xyz;
  vNormal = normalize(mat3(modelMatrix) * normal);
  vPane = uv;
  gl_Position = place(world);
}
`

// Fixed panes and door leaves share one glass, on the login background too, so the doors
// that open are the doors that were there all along.
export const glassFragment = /* glsl */ `
precision highp float;
in vec3 vPosition;
in vec3 vNormal;
in vec2 vPane;
out vec4 outColor;
uniform vec2 uWarp;
uniform float uCoating;
${environment}
void main() {
  vec3 incoming = normalize(vPosition - uCamera);
  vec3 normal = normalize(vNormal);
  if (dot(normal, incoming) > 0.0) normal = -normal;
  // Tempered panes are never quite flat or quite parallel to each other.
  vec2 bow = (vPane - 0.5) * 0.010 + uWarp;
  vec3 tilted = normalize(normal + vec3(bow.x * abs(normal.z), bow.y, bow.x * abs(normal.x)));
  float facing = clamp(dot(-incoming, normal), 0.0, 1.0);
  float fresnel = uCoating + (1.0 - uCoating) * pow(1.0 - facing, 5.0);
  vec3 reflection = reflected(vPosition, reflect(incoming, tilted), 0.0);
  // Solar-control tint: the stronger the mirror, the less of the interior comes through.
  float cover = clamp(fresnel + 0.06 + uCoating * 0.5, 0.0, 1.0);
  outColor = vec4(reflection * fresnel * 1.45 + vec3(0.010, 0.018, 0.015) * cover, cover);
}
`

export const metalFragment = /* glsl */ `
precision highp float;
in vec3 vPosition;
in vec3 vNormal;
in vec2 vPane;
out vec4 outColor;
uniform vec3 uBase;
uniform vec3 uSpecular;
uniform float uBlur;
${environment}
${displayLight}
void main() {
  vec3 incoming = normalize(vPosition - uCamera);
  vec3 normal = normalize(vNormal);
  float facing = clamp(dot(-incoming, normal), 0.0, 1.0);
  vec3 specular = uSpecular + (1.0 - uSpecular) * pow(1.0 - facing, 5.0) * 0.6;
  // Canopy downlights above the threshold, plus the last sun from the left.
  float lamp = 0.35 + 0.65 * smoothstep(0.4, 3.3, vPosition.y);
  lamp *= 0.75 + 0.6 * max(dot(normal, vec3(-0.85, 0.15, -0.5)), 0.0);
  vec3 mirrored = reflect(incoming, normal);
  vec3 shone = uBase * fromDisplay(vPosition, normal) + mirroredDisplay(vPosition, mirrored, 0.5) * specular;
  outColor = vec4(uBase * lamp + reflected(vPosition, mirrored, uBlur) * specular + shone, 1.0);
}
`

export const flatVertex = /* glsl */ `
${place}
void main() {
  gl_Position = place(modelMatrix * vec4(position, 1.0));
}
`

export const flatFragment = /* glsl */ `
precision highp float;
uniform vec4 uColour;
out vec4 outColor;
void main() {
  outColor = uColour;
}
`

// The sign on the lobby wall: red in its mask is the lettering, green the green parts. The
// letters are lit from within and stand just off the wall, so a halo surrounds them.
export const signFragment = /* glsl */ `
precision highp float;
in vec2 vPane;
out vec4 outColor;
uniform sampler2D uSign;
const vec3 WHITE = vec3(0.97, 0.96, 0.93);
const vec3 GREEN = vec3(0.10, 0.66, 0.12);
void main() {
  vec2 ink = texture(uSign, vPane).rg;
  vec2 around = textureLod(uSign, vPane, 4.5).rg * 0.6 + textureLod(uSign, vPane, 6.0).rg * 0.4;
  vec2 edge = smoothstep(vec2(0.0), vec2(0.12), vPane) * smoothstep(vec2(0.0), vec2(0.12), 1.0 - vPane);
  float cover = min(ink.r + ink.g, 1.0);
  vec3 halo = (WHITE * around.r + GREEN * around.g) * 0.16 * edge.x * edge.y;
  outColor = vec4(WHITE * ink.r + GREEN * ink.g + halo * (1.0 - cover), cover);
}
`

// The display's housing, faintly lit at the rim of the picture.
export const housingFragment = /* glsl */ `
precision highp float;
in vec3 vPosition;
out vec4 outColor;
${displayLight}
void main() {
  float rim = length(max(abs(vPosition.xy - DISPLAY_CENTRE.xy) - uDisplaySize * 0.5, 0.0));
  outColor = vec4(vec3(0.022, 0.024, 0.025) + uDisplayLight * 0.05 * exp(-rim * 22.0), 1.0);
}
`

// Lies over the live page. Asleep it hides it; awake it only seats the picture in the room,
// a touch below full brightness and falling away at the rim, until the visitor arrives.
export const pictureFragment = /* glsl */ `
precision highp float;
in vec2 vPane;
out vec4 outColor;
uniform vec4 uColour;
uniform float uSeated;
void main() {
  vec2 rim = abs(vPane - 0.5) * 2.0;
  float shade = uSeated * (0.06 + 0.10 * smoothstep(0.55, 1.05, length(rim) * 0.75));
  outColor = vec4(uColour.rgb * (1.0 - shade), uColour.a + (1.0 - uColour.a) * shade);
}
`
