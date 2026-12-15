import * as THREE from 'three';
import { SharedAtmosphereUniforms } from './atmosphere';

export interface VoxelMaterialBundle {
  terrainMaterial: THREE.MeshStandardMaterial;
  emissiveMaterial: THREE.MeshStandardMaterial;
  waterMaterial: THREE.MeshStandardMaterial;
  waterTimeUniform: { value: number };
  dispose: () => void;
}

const SHARED_ATMOS_UNIFORM_DECLS = /* glsl */ `
  uniform vec3 uAtmosFogColor;
  uniform vec3 uAtmosZenithColor;
  uniform vec3 uAtmosSunDir;
  uniform vec3 uAtmosSunColor;
  uniform float uAtmosFogDensity;
  uniform float uAtmosFogNear;
  uniform float uAtmosFogFar;
  uniform float uAtmosOvercast;
  uniform float uAtmosHeightFogY;
  uniform float uAtmosHeightFogDensity;
  uniform float uAtmosSunScatter;
  uniform vec3 uAtmosGiColor;
  uniform float uAtmosGiStrength;
  uniform float uAtmosLightningFlash;
  uniform vec3 uAtmosLightningDir;

  // Exact same directional Rayleigh/Mie skybox equation as AtmosphereSystem.skyMaterial (in linear HDR space)
  vec3 evalAtmosSky(vec3 dir) {
    float elev = clamp(dir.y, 0.0, 1.0);
    float curve = pow(elev, mix(0.52, 0.36, uAtmosOvercast));
    vec3 sky = mix(uAtmosFogColor, uAtmosZenithColor, curve);

    if (dir.y < 0.0) {
      vec3 lowerCol = mix(uAtmosFogColor, uAtmosZenithColor * 0.65 + uAtmosFogColor * 0.35, 0.25);
      sky = mix(uAtmosFogColor, lowerCol, smoothstep(0.0, 0.45, -dir.y));
    }

    vec3 sDir = normalize(uAtmosSunDir);
    float sunDot = max(dot(dir, sDir), 0.0);
    float sunClear = 1.0 - smoothstep(0.18, 0.85, uAtmosOvercast);
    float sunVisibility = smoothstep(-0.10, 0.08, sDir.y) * sunClear;
    float lowSun = 1.0 - smoothstep(0.05, 0.58, sDir.y);
    float horizonBand = exp(-abs(dir.y) * mix(4.2, 2.4, lowSun));
    float mieGlow = pow(sunDot, 3.0) * horizonBand * (0.14 + lowSun * 0.34) * sunVisibility;
    vec3 mieColor = mix(uAtmosFogColor, uAtmosSunColor, 0.72);
    sky = mix(sky, mieColor, clamp(mieGlow * 0.65, 0.0, 0.58)) + uAtmosSunColor * (mieGlow * 0.16);

    if (uAtmosLightningFlash > 0.005) {
      float lDot = max(dot(dir, normalize(uAtmosLightningDir)), 0.0);
      float boltSheet = pow(lDot, 3.0) * 0.75 + 0.25 * smoothstep(0.0, 0.65, elev);
      sky += vec3(0.76, 0.88, 1.0) * uAtmosLightningFlash * boltSheet * 0.95;
    }
    return sky;
  }

  void computeAtmosBlend(vec3 worldPos, out vec3 skyCol, out float aerialFade, out float totalAtmos) {
    vec3 viewVec = worldPos - cameraPosition;
    float dist = length(viewVec);
    vec3 viewDir = viewVec / max(dist, 0.001);
    skyCol = evalAtmosSky(viewDir);

    // Subtle lowland valley height mist
    float valleyBand = 1.0 - smoothstep(uAtmosHeightFogY - 10.0, uAtmosHeightFogY + 28.0, worldPos.y);
    float valleyMist = (1.0 - exp(-dist * uAtmosFogDensity)) * valleyBand * uAtmosHeightFogDensity * 0.85;

    // Smooth aerial perspective dissolving 100% into the exact skybox pixel before the distant horizon edge
    float tNear = uAtmosFogNear * 0.35;
    float tFar = max(uAtmosFogFar, tNear + 40.0);
    float linDist = clamp((dist - tNear) / (tFar - tNear), 0.0, 1.0);
    aerialFade = smoothstep(0.0, 1.0, pow(linDist, 1.25));

    totalAtmos = clamp(1.0 - (1.0 - valleyMist) * (1.0 - aerialFade), 0.0, 1.0);
  }
`;

function bindAtmosphereUniforms(
  uniforms: Record<string, THREE.IUniform>,
  atmosUniforms: SharedAtmosphereUniforms
): void {
  uniforms.uAtmosFogColor = atmosUniforms.uAtmosFogColor;
  uniforms.uAtmosZenithColor = atmosUniforms.uAtmosZenithColor;
  uniforms.uAtmosSunDir = atmosUniforms.uAtmosSunDir;
  uniforms.uAtmosSunColor = atmosUniforms.uAtmosSunColor;
  uniforms.uAtmosFogDensity = atmosUniforms.uAtmosFogDensity;
  uniforms.uAtmosFogNear = atmosUniforms.uAtmosFogNear;
  uniforms.uAtmosFogFar = atmosUniforms.uAtmosFogFar;
  uniforms.uAtmosOvercast = atmosUniforms.uAtmosOvercast;
  uniforms.uAtmosHeightFogY = atmosUniforms.uAtmosHeightFogY;
  uniforms.uAtmosHeightFogDensity = atmosUniforms.uAtmosHeightFogDensity;
  uniforms.uAtmosSunScatter = atmosUniforms.uAtmosSunScatter;
  uniforms.uAtmosGiColor = atmosUniforms.uAtmosGiColor;
  uniforms.uAtmosGiStrength = atmosUniforms.uAtmosGiStrength;
  uniforms.uAtmosLightningFlash = atmosUniforms.uAtmosLightningFlash;
  uniforms.uAtmosLightningDir = atmosUniforms.uAtmosLightningDir;
}

/**
 * Creates the three shared PBR voxel materials (opaque terrain/architecture, emissive accents,
 * and animated ocean/alpine-lake/waterfall water) injected with unified linear-space directional
 * skybox horizon dissolution, valley mist, biome GI bounce, water sky reflections, and rain wetness.
 */
export function createVoxelMaterials(
  atmosUniforms: SharedAtmosphereUniforms,
  weatherWetnessUniform: { value: number },
  weatherWindUniform: { value: number }
): VoxelMaterialBundle {
  const waterTimeUniform = { value: 0 };

  const terrainMaterial = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.88,
    metalness: 0.02,
  });

  const emissiveMaterial = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.28,
    metalness: 0.06,
    emissive: new THREE.Color('#ffffff'),
    emissiveIntensity: 0.95,
  });

  // Modulate emissive radiance by true vertex color so cyan/amethyst crystals, emerald glow moss,
  // warm golden lanterns & fiery orange torch sconces radiate in their authentic hues while dissolving
  // cleanly into the atmospheric horizon at extreme range.
  emissiveMaterial.customProgramCacheKey = () => 'voxel_emissive_truehue_v2';
  emissiveMaterial.onBeforeCompile = (shader) => {
    shader.uniforms.uEmissiveTime = waterTimeUniform;
    bindAtmosphereUniforms(shader.uniforms, atmosUniforms);

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         varying vec3 vEmissiveWorldPos;`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
         vec4 emWp = vec4( transformed, 1.0 );
         #ifdef USE_INSTANCING
           emWp = instanceMatrix * emWp;
         #endif
         emWp = modelMatrix * emWp;
         vEmissiveWorldPos = emWp.xyz;`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform float uEmissiveTime;
         varying vec3 vEmissiveWorldPos;
         ${SHARED_ATMOS_UNIFORM_DECLS}`
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
         float emPhase = vEmissiveWorldPos.x * 0.73 + vEmissiveWorldPos.y * 1.17 + vEmissiveWorldPos.z * 0.61;
         float isWarmFlame = step(0.18, diffuseColor.r - diffuseColor.b);
         float flameDance = 0.90 + 0.14 * sin(uEmissiveTime * 6.8 + emPhase * 2.1) + 0.06 * sin(uEmissiveTime * 13.4 - emPhase);
         float crystalPulse = 0.88 + 0.18 * sin(uEmissiveTime * 2.1 + emPhase);
         float emPulse = mix(crystalPulse, flameDance, isWarmFlame);
         totalEmissiveRadiance *= diffuseColor.rgb * emPulse;`
      )
      .replace(
        '#include <opaque_fragment>',
        `#include <opaque_fragment>
         vec3 emSkyCol;
         float emAerialFade;
         float emTotalAtmos;
         computeAtmosBlend(vEmissiveWorldPos, emSkyCol, emAerialFade, emTotalAtmos);
         // Let distant lanterns & glowing windows remain warm through mid-range mist, then dissolve cleanly at horizon
         float emHorizonBlend = smoothstep(0.18, 1.0, emTotalAtmos);
         gl_FragColor.rgb = mix(gl_FragColor.rgb, emSkyCol, emHorizonBlend);`
      )
      .replace('#include <fog_fragment>', '/* linear directional atmosphere applied before tone mapping */');
  };

  const waterMaterial = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.16,
    metalness: 0.08,
    transparent: true,
    opacity: 0.78,
    depthWrite: false,
  });

  // Animated ocean, alpine lake & cascading mountain waterfall shader with live atmospheric sky reflections
  // and 100% seamless directional skybox horizon dissolution
  waterMaterial.customProgramCacheKey = () => 'voxel_water_weather_v3';
  waterMaterial.onBeforeCompile = (shader) => {
    shader.uniforms.uWaterTime = waterTimeUniform;
    shader.uniforms.uWeatherWind = weatherWindUniform;
    bindAtmosphereUniforms(shader.uniforms, atmosUniforms);

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform float uWaterTime;
         uniform float uWeatherWind;
         varying vec3 vWaterWorldPos;
         varying vec3 vWaterWorldNormal;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         vec4 wp = modelMatrix * vec4(transformed, 1.0);
         vWaterWorldNormal = normalize((modelMatrix * vec4(normal, 0.0)).xyz);
         float isFlatWater = smoothstep(0.35, 0.75, abs(vWaterWorldNormal.y));
         float windChop = 1.0 + clamp((uWeatherWind - 3.5) / 10.0, 0.0, 1.35);
         transformed.y += isFlatWater * (sin(wp.x * 0.75 + uWaterTime * (1.9 + windChop * 0.45)) * 0.055 + cos(wp.z * 0.65 + uWaterTime * (1.5 + windChop * 0.35)) * 0.055) * windChop;
         vWaterWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform float uWaterTime;
         uniform float uWeatherWind;
         varying vec3 vWaterWorldPos;
         varying vec3 vWaterWorldNormal;
         ${SHARED_ATMOS_UNIFORM_DECLS}`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
         float cascadeMask = 1.0 - smoothstep(0.35, 0.75, abs(vWaterWorldNormal.y));
         float shimmer = sin(vWaterWorldPos.x * 1.4 + uWaterTime * 2.1) * cos(vWaterWorldPos.z * 1.4 - uWaterTime * 1.7);
         float stormFoam = clamp((uWeatherWind - 7.5) / 8.0, 0.0, 1.0);
         vec3 calmTint = vec3(0.05, 0.08, 0.09) * shimmer + vec3(0.035, 0.045, 0.055) * stormFoam * max(0.0, shimmer);
         diffuseColor.rgb += calmTint * (1.0 - cascadeMask);
         if (cascadeMask > 0.01) {
           float horiz = vWaterWorldPos.x * 1.35 + vWaterWorldPos.z * 1.15;
           float streakA = 0.5 + 0.5 * sin(vWaterWorldPos.y * 1.55 + uWaterTime * 11.5 + sin(horiz * 1.7) * 1.6);
           float streakB = 0.5 + 0.5 * sin(vWaterWorldPos.y * 3.1 + uWaterTime * 16.2 - horiz * 2.6);
           float foam = smoothstep(0.34, 0.90, streakA * 0.58 + streakB * 0.42);
           diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.84, 0.96, 1.0), cascadeMask * (0.24 + foam * 0.58));
           diffuseColor.a = mix(diffuseColor.a, 0.84 + foam * 0.14, cascadeMask);
         }`
      )
      .replace(
        '#include <opaque_fragment>',
        `#include <opaque_fragment>
         // Fresnel atmospheric sky reflection on flat seas & alpine lakes
         vec3 wViewVec = cameraPosition - vWaterWorldPos;
         vec3 wV = normalize(wViewVec);
         vec3 wN = normalize(vWaterWorldNormal);
         float wCascade = 1.0 - smoothstep(0.35, 0.75, abs(wN.y));
         float wFresnel = pow(1.0 - max(dot(wN, wV), 0.0), 3.4) * (1.0 - wCascade);
         vec3 wReflDir = reflect(-wV, wN);
         vec3 wSkyRefl = evalAtmosSky(vec3(wReflDir.x, max(0.02, wReflDir.y), wReflDir.z));
         gl_FragColor.rgb = mix(gl_FragColor.rgb, wSkyRefl, wFresnel * 0.44);

         // Exact linear-space directional skybox dissolution (seamless sea-to-sky horizon!)
         vec3 wSkyCol;
         float wAerialFade;
         float wTotalAtmos;
         computeAtmosBlend(vWaterWorldPos, wSkyCol, wAerialFade, wTotalAtmos);
         gl_FragColor.rgb = mix(gl_FragColor.rgb, wSkyCol, wTotalAtmos);
         gl_FragColor.a = mix(gl_FragColor.a, 1.0, wAerialFade * 0.78);`
      )
      .replace('#include <fog_fragment>', '/* linear directional atmosphere applied before tone mapping */');
  };

  // Shared terrain, settlement & distant vista material with rain wetness sheen, biome-tinted GI bounce,
  // lowland valley mist, and exact linear-space directional skybox horizon dissolution
  terrainMaterial.customProgramCacheKey = () => 'voxel_terrain_atmos_v4';
  terrainMaterial.onBeforeCompile = (shader) => {
    bindAtmosphereUniforms(shader.uniforms, atmosUniforms);
    shader.uniforms.uWeatherWetness = weatherWetnessUniform;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         varying vec3 vAtmosWorldPos;
         varying vec3 vAtmosWorldNormal;`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
         vec4 atmosWp = vec4( transformed, 1.0 );
         #ifdef USE_INSTANCING
           atmosWp = instanceMatrix * atmosWp;
         #endif
         atmosWp = modelMatrix * atmosWp;
         vAtmosWorldPos = atmosWp.xyz;
         vAtmosWorldNormal = normalize( mat3( modelMatrix ) * objectNormal );`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform float uWeatherWetness;
         varying vec3 vAtmosWorldPos;
         varying vec3 vAtmosWorldNormal;
         ${SHARED_ATMOS_UNIFORM_DECLS}`
      )
      .replace(
        '#include <opaque_fragment>',
        `#include <opaque_fragment>
         // Rain-dampened stone/wood/grass darkening & subtle glancing sky sheen on exposed top surfaces
         if (uWeatherWetness > 0.01) {
           vec3 wetView = normalize(cameraPosition - vAtmosWorldPos);
           float upExposure = smoothstep(0.15, 0.85, vAtmosWorldNormal.y);
           float wetDarken = 1.0 - uWeatherWetness * (0.08 + upExposure * 0.12);
           float wetFresnel = pow(1.0 - max(dot(normalize(vAtmosWorldNormal), wetView), 0.0), 3.0);
           gl_FragColor.rgb *= wetDarken;
           gl_FragColor.rgb += uAtmosFogColor * (wetFresnel * upExposure * uWeatherWetness * 0.20);
         }

         // Soft biome-tinted Global Illumination bounce lift in linear space (softens shadowed faces & undersides)
         float giMask = clamp(0.56 - vAtmosWorldNormal.y * 0.34, 0.14, 0.86);
         gl_FragColor.rgb += gl_FragColor.rgb * uAtmosGiColor * uAtmosGiStrength * giMask;

         // Exact linear-space directional skybox dissolution & valley height mist (tone-mapped identically to sky dome!)
         vec3 tSkyCol;
         float tAerialFade;
         float tTotalAtmos;
         computeAtmosBlend(vAtmosWorldPos, tSkyCol, tAerialFade, tTotalAtmos);
         gl_FragColor.rgb = mix(gl_FragColor.rgb, tSkyCol, tTotalAtmos);`
      )
      .replace('#include <fog_fragment>', '/* linear directional atmosphere applied before tone mapping */');
  };

  return {
    terrainMaterial,
    emissiveMaterial,
    waterMaterial,
    waterTimeUniform,
    dispose: () => {
      terrainMaterial.dispose();
      emissiveMaterial.dispose();
      waterMaterial.dispose();
    },
  };
}
