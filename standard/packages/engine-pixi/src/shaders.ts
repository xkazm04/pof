/**
 * GLSL for the deferred normal-map lighting path (WebGL2 / GLSL ES 3.00; Pixi adds the version and
 * precision header). The sprites are drawn batched into an albedo target and a normal target, then
 * ONE full-screen pass lights every pixel: lighting is a fill cost paid once per pixel, independent
 * of sprite count, and the sprites keep batching by texture page.
 *
 * Falloff and Lambert match `attenuation` / `lambert` in @pof-std/engine-render (the floor tier's
 * CPU tint), so the tiers agree on where the light is.
 */
import { MAX_POINT_LIGHTS } from '@pof-std/engine-render';

export const quadVertex = `
in vec2 aPosition;
in vec2 aUV;
out vec2 vUV;
out vec2 vPos;
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;
void main() {
  mat3 mvp = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix;
  gl_Position = vec4((mvp * vec3(aPosition, 1.0)).xy, 0.0, 1.0);
  vUV = aUV;
  vPos = aPosition;
}`;

/** Inputs: premultiplied albedo, premultiplied normal (alpha 0 = no normal: lit flat), emissive. */
export const lightingFragment = `
#define MAX_LIGHTS ${MAX_POINT_LIGHTS}
in vec2 vUV;
in vec2 vPos;
out vec4 finalColor;
uniform sampler2D uAlbedo;
uniform sampler2D uNormal;
uniform sampler2D uEmissive;
uniform vec4 uLightPos[MAX_LIGHTS];   // x, y screen px; z height px; w radius px
uniform vec4 uLightColor[MAX_LIGHTS]; // rgb = colour * intensity
uniform float uLightCount;
uniform vec3 uAmbient;
uniform vec3 uRimDir;                 // xy: travel direction, y up; z: 1 = rim on
uniform vec3 uRimColor;
uniform float uUseEmissive;
void main() {
  vec4 a = texture(uAlbedo, vUV);
  vec3 base = a.a > 0.0 ? a.rgb / a.a : vec3(0.0);
  vec4 nt = texture(uNormal, vUV);
  vec3 n = vec3(0.0, 0.0, 1.0);
  if (nt.a > 0.02) n = normalize((nt.rgb / nt.a) * 2.0 - 1.0);
  vec3 light = uAmbient;
  for (int i = 0; i < MAX_LIGHTS; i++) {
    if (float(i) >= uLightCount) break;
    vec4 lp = uLightPos[i];
    vec2 d = lp.xy - vPos;
    float k = max(0.0, 1.0 - length(d) / lp.w);
    vec3 L = normalize(vec3(d.x, -d.y, lp.z));
    light += uLightColor[i].rgb * max(dot(n, L), 0.0) * k * k;
  }
  vec3 col = base * light;
  if (uRimDir.z > 0.5) {
    float edge = pow(1.0 - clamp(n.z, 0.0, 1.0), 2.0);
    float facing = max(dot(normalize(n.xy + vec2(1e-4)), -uRimDir.xy), 0.0);
    col += uRimColor * edge * facing;
  }
  vec4 outc = vec4(col * a.a, a.a);
  if (uUseEmissive > 0.5) outc.rgb += texture(uEmissive, vUV).rgb;
  finalColor = outc;
}`;

/** Turns an albedo page into a flat-normal page with the same alpha shape: (0.5, 0.5, 1) * a. */
export const flattenFragment = `
in vec2 vUV;
in vec2 vPos;
out vec4 finalColor;
uniform sampler2D uTexture;
void main() {
  float a = texture(uTexture, vUV).a;
  finalColor = vec4(0.5 * a, 0.5 * a, a, a);
}`;
