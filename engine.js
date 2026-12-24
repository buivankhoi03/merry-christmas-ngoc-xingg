/**
 * NoelSceneEngine (Interactive Gift & Progressive Decoration Edition):
 * - Starts with a floating 3D Christmas gift box in a snowy night sky.
 * - Clicking the gift opens the lid with a warm light burst and blooms the emerald 3D Christmas tree.
 * - Every tap on the tree upgrades its decorations through 5 magical levels + hangs persistent
 *   twinkling ornaments (baubles, stars, snowflakes, hearts) right where you touch!
 */
(function (global) {
  "use strict";

  const THEMES = {
    emerald: {
      bgCenter: [0.032, 0.088, 0.175],
      bgEdge: [0.009, 0.024, 0.064],
      foliageDeep: [0.03, 0.25, 0.17],
      foliageMid: [0.10, 0.58, 0.39],
      foliageTip: [0.76, 1.0, 0.93],
      starCore: [1.0, 0.99, 0.88],
      starGlow: [1.0, 0.82, 0.30],
      garlandCore: [1.0, 0.98, 0.86],
      garlandGlow: [1.0, 0.78, 0.28],
      ribbonHex: "#e84b68",
      ribbonDarkHex: "#b82d49",
      ribbonLightHex: "#ff9bb0",
      boxGlowHex: "rgba(255, 210, 115, 0.48)",
      burstColors: ["#ffe580", "#7cf5cb", "#ff8fc8", "#7ce2ff", "#ffffff"]
    },
    pink: {
      bgCenter: [0.075, 0.032, 0.125],
      bgEdge: [0.015, 0.008, 0.034],
      foliageDeep: [0.58, 0.18, 0.42],
      foliageMid: [1.0, 0.56, 0.78],
      foliageTip: [1.0, 0.95, 0.98],
      starCore: [1.0, 0.98, 0.92],
      starGlow: [1.0, 0.78, 0.44],
      garlandCore: [1.0, 0.95, 0.98],
      garlandGlow: [1.0, 0.44, 0.72],
      ribbonHex: "#f48bb6",
      ribbonDarkHex: "#d46595",
      ribbonLightHex: "#ffc3dc",
      boxGlowHex: "rgba(255, 140, 195, 0.48)",
      burstColors: ["#ff9ec8", "#ffe4f0", "#ffd97d", "#c9a8ff", "#ffffff"]
    },
    gold: {
      bgCenter: [0.085, 0.062, 0.028],
      bgEdge: [0.016, 0.012, 0.008],
      foliageDeep: [0.46, 0.26, 0.08],
      foliageMid: [0.96, 0.72, 0.32],
      foliageTip: [1.0, 0.98, 0.88],
      starCore: [1.0, 0.99, 0.92],
      starGlow: [1.0, 0.80, 0.26],
      garlandCore: [1.0, 0.99, 0.92],
      garlandGlow: [1.0, 0.74, 0.24],
      ribbonHex: "#f4be58",
      ribbonDarkHex: "#c98f2e",
      ribbonLightHex: "#ffe6a8",
      boxGlowHex: "rgba(255, 200, 105, 0.48)",
      burstColors: ["#ffe48a", "#fff7d6", "#ff9e78", "#9ee4ff", "#ffffff"]
    }
  };

  function clamp(v, min, max) {
    return v < min ? min : v > max ? max : v;
  }

  function smoothstep(edge0, edge1, x) {
    const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
    return t * t * (3 - 2 * t);
  }

  function easeOutCubic(t) {
    t = clamp(t, 0, 1);
    return 1 - Math.pow(1 - t, 3);
  }

  function easeInOutCubic(t) {
    t = clamp(t, 0, 1);
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  }

  function createRng(seed) {
    let s = seed >>> 0;
    return function () {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  // ===== GLSL Shaders =====
  const PARTICLE_VERT = `
    precision highp float;

    attribute vec3 aPos;
    attribute vec3 aColor;
    // group: 0=tree, 1=lights, 2=star, 3=gifts, 4=butterfly, 5=snow/stars, 6=garland
    attribute vec4 aMeta;
    attribute vec4 aExtra;

    uniform float uTime;
    uniform float uAspect;
    uniform float uPixelRatio;
    uniform float uViewportH;
    uniform vec2 uParallax;

    uniform float uIntro;           // 0..1 tree bloom-in after gift opens
    uniform float uGarlandProgress; // Level 1: 0..1 golden spiral garland trace
    uniform float uLightsBoost;     // Level 2: 0..1 vibrant colorful ornaments boost
    uniform float uButterflyReveal; // Level 3: 0..1 4 glowing butterflies fly out
    uniform float uStarAura;        // Level 4: 0..1 radiant star + gift glow boost
    uniform float uMagicSnow;       // Level 5: 0..1 blizzard sparkle & magic glow
    uniform float uPulseWave;       // upward wave on tap
    uniform float uPulsePower;

    uniform vec3 uFoliageDeep;
    uniform vec3 uFoliageMid;
    uniform vec3 uFoliageTip;
    uniform vec3 uStarCore;
    uniform vec3 uStarGlow;
    uniform vec3 uGarlandCore;
    uniform vec3 uGarlandGlow;

    varying vec3 vColor;
    varying float vAlpha;
    varying float vSparkle;

    mat2 rot2(float a) {
      float c = cos(a);
      float s = sin(a);
      return mat2(c, -s, s, c);
    }

    float sstep(float e0, float e1, float x) {
      float t = clamp((x - e0) / (e1 - e0), 0.0, 1.0);
      return t * t * (3.0 - 2.0 * t);
    }

    void main() {
      float group = aMeta.x;
      float param = aMeta.y;
      float seed  = aMeta.z;
      float baseSize = aMeta.w;

      vec3 pos = aPos;
      vec3 col = aColor;
      float alpha = 0.0;
      float size = baseSize;
      float sparkle = 0.0;

      float treeSpin = uTime * 0.16;
      float introEase = sstep(0.0, 1.0, uIntro * 1.25 - aExtra.y * 0.25);

      if (group < 0.5) {
        // ===== GROUP 0: LUSH LAYERED EMERALD PINE TREE =====
        if (uIntro > 0.001) {
          float swirl = (1.0 - introEase) * (3.4 + seed * 1.5);
          pos.xz = rot2(treeSpin + swirl) * (pos.xz * (0.10 + 0.90 * introEase));
          pos.y = mix(-1.25, pos.y, introEase);
          pos.x += sin(uTime * 1.4 + seed * 18.0 + pos.y * 2.5) * 0.006;

          float twinkle = 0.55 + 0.45 * sin(uTime * (2.2 + fract(seed * 7.1) * 3.8) + seed * 62.83);
          float glint = pow(max(0.0001, sin(uTime * (1.7 + fract(seed * 13.3) * 2.4) + seed * 91.0)), 16.0);
          float waveBoost = exp(-abs(aExtra.y - uPulseWave) * 14.0) * uPulsePower;

          float outerMask = param;
          vec3 baseCol = mix(uFoliageDeep, uFoliageMid, sstep(0.10, 0.72, outerMask));
          baseCol = mix(baseCol, uFoliageTip, sstep(0.75, 1.0, outerMask) * (0.78 + 0.18 * uMagicSnow));
          col = mix(baseCol, vec3(1.0, 0.99, 0.94), clamp(glint * 0.92 + waveBoost * 0.85, 0.0, 1.0));

          sparkle = clamp(glint + waveBoost * 0.9 + uMagicSnow * 0.15, 0.0, 1.0);
          alpha = introEase * (0.28 + 0.34 * twinkle) * (0.58 + 0.42 * outerMask) + introEase * (glint * 0.78 + waveBoost * 0.85);
          size = baseSize * (0.85 + 0.30 * twinkle + glint * 0.85 + waveBoost * 0.9);
        }

      } else if (group < 1.5) {
        // ===== GROUP 1: COLORFUL CHRISTMAS ORNAMENTS & FAIRY LIGHTS =====
        if (uIntro > 0.001) {
          float swirl = (1.0 - introEase) * 3.4;
          pos.xz = rot2(treeSpin + swirl) * (pos.xz * (0.10 + 0.90 * introEase));
          pos.y = mix(-1.25, pos.y, introEase);

          // Level 0 shows ~35% soft warm bulbs; Level 2 unlocks 100% vibrant multicolored baubles!
          float isBonusOrnament = aExtra.w; // 0 = base lights, 1 = extra festive level-2 lights
          float lightVis = mix(1.0, uLightsBoost, isBonusOrnament);
          float brightness = mix(0.55, 1.15, uLightsBoost);

          float twinkle = 0.62 + 0.38 * sin(uTime * (2.8 + fract(seed * 5.3) * 3.8) + seed * 50.0);
          float waveBoost = exp(-abs(aExtra.y - uPulseWave) * 12.0) * uPulsePower;
          float coreFlag = aExtra.z;

          col = mix(aColor, vec3(1.0, 1.0, 0.98), clamp(coreFlag * 0.55 + waveBoost * 0.6, 0.0, 1.0));
          sparkle = clamp((coreFlag * 0.65 * twinkle + waveBoost) * (0.65 + 0.35 * uLightsBoost), 0.0, 1.0);
          alpha = introEase * lightVis * brightness * (0.42 + 0.42 * twinkle + waveBoost * 0.65);
          size = baseSize * (0.85 + 0.25 * uLightsBoost + 0.30 * twinkle + waveBoost * 0.65);
        }

      } else if (group < 2.5) {
        // ===== GROUP 2: RADIANT 5-POINT GOLDEN STAR =====
        if (uIntro > 0.35) {
          float starIntro = sstep(0.35, 1.0, uIntro);
          float scaleBoost = 1.0 + 0.24 * uStarAura;
          float beat = 1.0 + 0.06 * sin(uTime * 2.8) + 0.15 * uPulsePower;
          vec3 localStar = pos * beat * scaleBoost * starIntro;
          localStar.xz = rot2(sin(uTime * 0.85) * 0.24) * localStar.xz;
          pos = localStar + vec3(0.0, 0.98, 0.0);

          float twinkle = 0.72 + 0.28 * sin(uTime * 4.2 + seed * 42.0);
          float glint = pow(max(0.0001, sin(uTime * 2.6 + seed * 73.0)), 10.0);
          col = mix(uStarGlow, uStarCore, clamp(param * 0.72 + glint * 0.85 + uStarAura * 0.2, 0.0, 1.0));
          sparkle = clamp(0.45 * param + glint * 0.8 + uStarAura * 0.45 + uPulsePower * 0.5, 0.0, 1.0);
          alpha = starIntro * (0.40 + 0.52 * param + 0.28 * uStarAura) * twinkle;
          size = baseSize * (0.9 + 0.25 * uStarAura + 0.35 * twinkle + glint * 0.7);
        }

      } else if (group < 3.5) {
        // ===== GROUP 3: SPARKLING 3D PARTICLE GIFT BOXES UNDER TREE =====
        if (uIntro > 0.20) {
          float giftIntro = sstep(0.20, 0.95, uIntro);
          pos.y = mix(-1.42, pos.y, giftIntro);

          float twinkle = 0.62 + 0.38 * sin(uTime * (2.2 + fract(seed * 6.7) * 3.0) + seed * 45.0);
          float glint = pow(max(0.0001, sin(uTime * 2.2 + seed * 81.0)), 14.0);
          col = mix(aColor, vec3(1.0, 0.98, 0.94), clamp(param * 0.52 + glint * 0.85 + uStarAura * 0.22, 0.0, 1.0));
          sparkle = clamp(glint * 0.75 + uStarAura * 0.3, 0.0, 1.0);
          alpha = giftIntro * (0.34 + 0.42 * twinkle + glint * 0.55 + uStarAura * 0.24);
          size = baseSize * (0.88 + 0.18 * uStarAura + 0.28 * twinkle + glint * 0.6);
        }

      } else if (group < 4.5) {
        // ===== GROUP 4: 4 GLOWING PARTICLE BUTTERFLIES (UNLOCKED AT LEVEL 3) =====
        if (uButterflyReveal > 0.001) {
          float bIntro = sstep(0.0, 1.0, uButterflyReveal);
          float bIdx = aExtra.w;
          float flapSpeed = (5.4 + bIdx * 0.65) * (1.0 + uPulsePower * 0.45);
          float flapAngle = sin(uTime * flapSpeed + bIdx * 1.9) * 0.78;

          vec3 bLocal = pos;
          float side = bLocal.x >= 0.0 ? 1.0 : -1.0;
          float wx = abs(bLocal.x);
          bLocal.x = side * wx * cos(flapAngle);
          bLocal.z += wx * sin(flapAngle) * 0.95;

          float tiltZ = (bIdx < 1.5 ? 0.18 : -0.18) + sin(uTime * 1.1 + bIdx) * 0.10;
          float yawY = (bIdx < 1.5 ? 0.32 : -0.36) + cos(uTime * 0.75 + bIdx * 1.4) * 0.22;
          bLocal.xy = rot2(tiltZ) * bLocal.xy;
          bLocal.xz = rot2(yawY) * bLocal.xz;

          vec3 targetAnchor = aExtra.xyz;
          targetAnchor.x += sin(uTime * (0.55 + bIdx * 0.11) + bIdx * 2.1) * 0.14;
          targetAnchor.y += cos(uTime * (0.72 + bIdx * 0.13) + bIdx * 1.7) * 0.10;
          targetAnchor.z += sin(uTime * 0.48 + bIdx * 2.8) * 0.12;

          // Butterflies emerge gracefully out from the glowing tree center!
          vec3 anchor = mix(vec3(0.0, 0.05, 0.2), targetAnchor, bIntro);
          pos = anchor + bLocal * (0.2 + 0.8 * bIntro);

          float twinkle = 0.68 + 0.32 * sin(uTime * 4.5 + seed * 55.0);
          float outlineMask = param;
          col = mix(aColor, vec3(1.0, 0.99, 1.0), clamp(outlineMask * 0.58 + uPulsePower * 0.25, 0.0, 1.0));
          sparkle = outlineMask * 0.48;
          alpha = bIntro * (0.28 + 0.56 * outlineMask) * twinkle;
          size = baseSize * (0.88 + 0.30 * outlineMask);
        }

      } else if (group < 5.5) {
        // ===== GROUP 5: RICH FALLING SNOW & WINTER STARRY SKY =====
        float isSnow = param;
        float isExtraSnow = aExtra.x; // 0 = always falling snow, 1 = extra blizzard snow at Level 5
        float snowVis = mix(1.0, uMagicSnow, isExtraSnow);

        if (isSnow > 0.5) {
          if (snowVis > 0.005) {
            float fallSpeed = (0.14 + fract(seed * 6.3) * 0.26) * (1.0 + 0.25 * uMagicSnow);
            float yRange = 4.6;
            float yPos = mod(pos.y - uTime * fallSpeed + 2.3, yRange) - 2.3;
            float windSway = sin(uTime * (0.65 + fract(seed * 3.7) * 0.85) + seed * 31.4) * (0.14 + fract(seed * 2.3) * 0.12);
            float driftX = mod(pos.x + windSway + uTime * 0.03 + 4.8, 9.6) - 4.8;
            pos = vec3(driftX, yPos, pos.z);

            float twinkle = 0.72 + 0.28 * sin(uTime * (1.8 + fract(seed * 7.7) * 2.2) + seed * 40.0);
            col = aColor;
            alpha = snowVis * (0.36 + 0.54 * fract(seed * 4.9)) * twinkle;
            size = baseSize * (0.85 + 0.30 * twinkle);
          }
        } else {
          float twinkle = 0.35 + 0.65 * sin(uTime * (1.4 + fract(seed * 8.9) * 2.5) + seed * 52.0);
          col = aColor;
          alpha = 0.24 + 0.56 * twinkle;
          size = baseSize * (0.75 + 0.45 * twinkle);
        }

      } else {
        // ===== GROUP 6: GOLDEN SPIRAL FAIRY GARLAND (UNLOCKED AT LEVEL 1) =====
        if (uGarlandProgress > 0.001 && param <= uGarlandProgress) {
          pos.xz = rot2(treeSpin) * pos.xz;
          float distFromHead = uGarlandProgress - param;
          float headFlash = exp(-distFromHead * 22.0);
          float flowShimmer = 0.74 + 0.26 * sin(uTime * 5.2 - param * 28.0 + seed * 12.0);
          float coreMask = aExtra.x;

          col = mix(uGarlandGlow, uGarlandCore, clamp(coreMask * 0.78 + headFlash * 0.9, 0.0, 1.0));
          alpha = (0.30 + 0.38 * coreMask) * flowShimmer + headFlash * 0.90;
          size = baseSize * (0.88 + 0.28 * coreMask + headFlash * 1.35);
          sparkle = headFlash * 0.85 + coreMask * 0.25;
        }
      }

      float camYaw = uParallax.x * 0.20;
      float camPitch = -0.07 + uParallax.y * 0.09;

      vec3 viewPos = pos;
      viewPos.xz = rot2(camYaw) * viewPos.xz;
      viewPos.yz = rot2(camPitch) * viewPos.yz;

      viewPos.z -= 3.95;
      viewPos.y -= 0.14;

      float fovScale = 2.18 * min(1.0, uAspect * 1.06);
      float depth = max(0.35, -viewPos.z);
      vec2 clipXY = vec2(viewPos.x / uAspect, viewPos.y) * (fovScale / depth);

      gl_Position = vec4(clipXY, clamp((depth - 0.5) / 14.0, -0.99, 0.99), 1.0);
      gl_PointSize = clamp(size * (uViewportH * 0.00108) * (3.95 / depth) * uPixelRatio, 1.0, 32.0);

      vColor = col;
      vAlpha = alpha;
      vSparkle = sparkle;
    }
  `;

  const PARTICLE_FRAG = `
    precision mediump float;

    varying vec3 vColor;
    varying float vAlpha;
    varying float vSparkle;

    void main() {
      if (vAlpha <= 0.003) discard;

      vec2 uv = gl_PointCoord - 0.5;
      float d = length(uv);
      if (d > 0.5) discard;

      float core = exp(-d * d * 32.0);
      float halo = exp(-d * 5.8) * 0.42;

      float crossGlint = 0.0;
      if (vSparkle > 0.16) {
        float ax = exp(-abs(uv.x) * 26.0) * exp(-abs(uv.y) * 5.5);
        float ay = exp(-abs(uv.y) * 26.0) * exp(-abs(uv.x) * 5.5);
        crossGlint = (ax + ay) * vSparkle * 0.85;
      }

      float intensity = (core + halo + crossGlint) * vAlpha;
      gl_FragColor = vec4(vColor * intensity, intensity);
    }
  `;

  const QUAD_VERT = `
    precision mediump float;
    attribute vec2 aPos;
    varying vec2 vUv;
    void main() {
      vUv = aPos * 0.5 + 0.5;
      gl_Position = vec4(aPos, 0.0, 1.0);
    }
  `;

  const BLUR_FRAG = `
    precision mediump float;
    uniform sampler2D uTex;
    uniform vec2 uDir;
    varying vec2 vUv;

    void main() {
      vec4 sum = texture2D(uTex, vUv) * 0.227027;
      sum += texture2D(uTex, vUv + uDir * 1.384615) * 0.316216;
      sum += texture2D(uTex, vUv - uDir * 1.384615) * 0.316216;
      sum += texture2D(uTex, vUv + uDir * 3.230769) * 0.070270;
      sum += texture2D(uTex, vUv - uDir * 3.230769) * 0.070270;
      gl_FragColor = sum;
    }
  `;

  const COMPOSITE_FRAG = `
    precision mediump float;
    uniform sampler2D uScene;
    uniform sampler2D uBloom;
    uniform float uBloomStrength;
    uniform vec3 uBgCenter;
    uniform vec3 uBgEdge;
    varying vec2 vUv;

    void main() {
      float radial = length((vUv - vec2(0.5, 0.50)) * vec2(1.1, 1.0));
      vec3 bg = mix(uBgCenter, uBgEdge, smoothstep(0.0, 0.88, radial));
      vec3 sceneCol = texture2D(uScene, vUv).rgb;
      vec3 bloomCol = texture2D(uBloom, vUv).rgb;
      vec3 color = bg + sceneCol + bloomCol * uBloomStrength;

      color = 1.0 - exp(-color * 1.24);
      gl_FragColor = vec4(color, 1.0);
    }
  `;

  function compileShader(gl, type, src) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      console.error("Shader compile error:", gl.getShaderInfoLog(sh));
      gl.deleteShader(sh);
      return null;
    }
    return sh;
  }

  function createProgram(gl, vsSrc, fsSrc) {
    const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
    if (!vs || !fs) return null;
    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      console.error("Program link error:", gl.getProgramInfoLog(prog));
      return null;
    }
    return prog;
  }

  function createFBO(gl, width, height) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { fbo, tex, width, height };
  }

  // ===== Build All ~42,900 Scene Particles =====
  function buildSceneParticles() {
    const rng = createRng(20261225);

    const TREE_COUNT = 23500;
    const LIGHT_CLUSTERS = 165;
    const LIGHTS_PER_CLUSTER = 16;
    const LIGHT_COUNT = LIGHT_CLUSTERS * LIGHTS_PER_CLUSTER;
    const STAR_COUNT = 1500;
    const GIFT_COUNT = 3200;
    const BUTTERFLY_COUNT = 3200;
    const SNOW_COUNT = 3200;
    const SKY_STAR_COUNT = 1400;
    const GARLAND_COUNT = 4200;

    const TOTAL =
      TREE_COUNT +
      LIGHT_COUNT +
      STAR_COUNT +
      GIFT_COUNT +
      BUTTERFLY_COUNT +
      SNOW_COUNT +
      SKY_STAR_COUNT +
      GARLAND_COUNT;

    const positions = new Float32Array(TOTAL * 3);
    const colors = new Float32Array(TOTAL * 3);
    const meta = new Float32Array(TOTAL * 4);
    const extra = new Float32Array(TOTAL * 4);

    let idx = 0;

    const TIER_COUNT = 7.0;
    function getPineRadius(h, theta) {
      const tierFloat = h * TIER_COUNT;
      const tierIdx = Math.floor(tierFloat);
      const tierPhase = tierFloat - tierIdx;
      const coneR = 1.24 * Math.pow(1.0 - h, 0.88) + 0.02;
      const tierFlare = 0.56 + 0.48 * Math.pow(1.0 - tierPhase, 0.72);
      const branchCount = Math.max(5, Math.round(14 - h * 8));
      const lobe = 0.82 + 0.24 * Math.cos(theta * branchCount + tierIdx * 1.618);
      return { r: coneR * tierFlare * lobe, tierPhase };
    }

    // --- GROUP 0: Lush Emerald Pine Foliage ---
    for (let i = 0; i < TREE_COUNT; i++) {
      const i3 = idx * 3;
      const i4 = idx * 4;
      const seed = rng();

      const h = 1.0 - Math.pow(rng(), 0.60);
      const yBase = -1.16 + h * 2.04;
      const theta = rng() * Math.PI * 2;
      const { r: maxR, tierPhase } = getPineRadius(h, theta);

      const shellRoll = rng();
      const radialFrac = shellRoll < 0.70
        ? 0.72 + 0.30 * Math.pow(rng(), 0.68)
        : 0.08 + 0.68 * Math.sqrt(rng());

      const rFinal = maxR * radialFrac + (rng() - 0.5) * 0.035;
      const droop = -0.095 * Math.pow(radialFrac, 1.7) * (1.0 - h * 0.55) * (1.0 - tierPhase * 0.48);
      const yFinal = yBase + droop + (rng() - 0.5) * 0.04;

      positions[i3] = Math.cos(theta) * rFinal;
      positions[i3 + 1] = yFinal;
      positions[i3 + 2] = Math.sin(theta) * rFinal;

      colors[i3] = 1;
      colors[i3 + 1] = 1;
      colors[i3 + 2] = 1;

      const outerWeight = clamp((radialFrac - 0.22) / 0.80, 0, 1);
      const pSize = 2.8 + Math.pow(rng(), 2.1) * 6.0 + (outerWeight > 0.82 ? 1.8 : 0.0);

      meta[i4] = 0;
      meta[i4 + 1] = outerWeight;
      meta[i4 + 2] = seed;
      meta[i4 + 3] = pSize;

      extra[i4] = theta;
      extra[i4 + 1] = h;
      extra[i4 + 2] = 0;
      extra[i4 + 3] = 0;

      idx++;
    }

    // --- GROUP 1: Colorful Glowing Christmas Ornaments & Fairy Lights ---
    const ornamentPalette = [
      [1.0, 0.88, 0.35], // warm gold
      [1.0, 0.36, 0.48], // ruby red / coral
      [0.40, 0.92, 1.0], // icy cyan
      [1.0, 0.56, 0.84], // pastel pink
      [1.0, 0.98, 0.90], // warm white
      [0.48, 1.0, 0.76]  // luminous mint
    ];

    for (let c = 0; c < LIGHT_CLUSTERS; c++) {
      const h = 0.05 + (c / LIGHT_CLUSTERS) * 0.88 + (rng() - 0.5) * 0.025;
      const hc = clamp(h, 0.04, 0.94);
      const theta = c * 2.39996 + rng() * 0.35;
      const { r: edgeR, tierPhase } = getPineRadius(hc, theta);
      const rCenter = edgeR * (0.90 + rng() * 0.14);
      const droop = -0.08 * (1.0 - hc * 0.55) * (1.0 - tierPhase * 0.45);
      const cx = Math.cos(theta) * rCenter;
      const cy = -1.16 + hc * 2.04 + droop;
      const cz = Math.sin(theta) * rCenter;

      // 35% are base warm lights shown immediately; 65% ignite dramatically on Tap Level 2!
      const isBonus = c % 3 !== 0 ? 1.0 : 0.0;
      const baseCol = isBonus < 0.5 ? [1.0, 0.94, 0.74] : ornamentPalette[c % ornamentPalette.length];
      const clusterSeed = rng();

      for (let j = 0; j < LIGHTS_PER_CLUSTER; j++) {
        const i3 = idx * 3;
        const i4 = idx * 4;
        const isCore = j < 6;
        const spread = isCore ? 0.018 : 0.048;

        const u = rng() * Math.PI * 2;
        const v = Math.acos(2 * rng() - 1);
        const rad = Math.cbrt(rng()) * spread;

        positions[i3] = cx + rad * Math.sin(v) * Math.cos(u);
        positions[i3 + 1] = cy + rad * Math.cos(v);
        positions[i3 + 2] = cz + rad * Math.sin(v) * Math.sin(u);

        colors[i3] = baseCol[0];
        colors[i3 + 1] = baseCol[1];
        colors[i3 + 2] = baseCol[2];

        meta[i4] = 1;
        meta[i4 + 1] = isCore ? 1.0 : 0.45;
        meta[i4 + 2] = clusterSeed + j * 0.01;
        meta[i4 + 3] = isCore ? 6.4 + rng() * 4.5 : 3.6 + rng() * 3.5;

        extra[i4] = theta;
        extra[i4 + 1] = hc;
        extra[i4 + 2] = isCore ? 1.0 : 0.25;
        extra[i4 + 3] = isBonus;

        idx++;
      }
    }

    // --- GROUP 2: Radiant 5-Point Golden Star on Tree Top ---
    const outerStarR = 0.165;
    const innerStarR = 0.068;
    const starVerts = [];
    for (let k = 0; k < 10; k++) {
      const ang = Math.PI / 2 + (k * Math.PI) / 5;
      const rad = k % 2 === 0 ? outerStarR : innerStarR;
      starVerts.push([Math.cos(ang) * rad, Math.sin(ang) * rad]);
    }

    for (let i = 0; i < STAR_COUNT; i++) {
      const i3 = idx * 3;
      const i4 = idx * 4;
      const seed = rng();

      const seg = Math.floor(rng() * 10);
      const v0 = starVerts[seg];
      const v1 = starVerts[(seg + 1) % 10];
      const t = rng();

      const isEdge = rng() < 0.55;
      const fill = isEdge ? 0.92 + rng() * 0.12 : Math.sqrt(rng()) * 0.92;
      positions[i3] = (v0[0] + (v1[0] - v0[0]) * t) * fill + (rng() - 0.5) * 0.009;
      positions[i3 + 1] = (v0[1] + (v1[1] - v0[1]) * t) * fill + (rng() - 0.5) * 0.009;
      positions[i3 + 2] = (rng() - 0.5) * (isEdge ? 0.025 : 0.055);

      colors[i3] = 1.0;
      colors[i3 + 1] = 0.92;
      colors[i3 + 2] = 0.55;

      meta[i4] = 2;
      meta[i4 + 1] = isEdge ? 0.95 : 0.65;
      meta[i4 + 2] = seed;
      meta[i4 + 3] = isEdge ? 4.4 + rng() * 3.8 : 3.2 + rng() * 3.2;

      extra[i4] = 0;
      extra[i4 + 1] = 1.0;
      extra[i4 + 2] = 0;
      extra[i4 + 3] = 0;

      idx++;
    }

    // --- GROUP 3: Row of 4 Sparkling 3D Particle Gift Boxes under Tree ---
    const giftDefs = [
      { cx: -0.62, cy: -1.17, cz: 0.30, w: 0.28, h: 0.23, d: 0.24, rot: 0.22, body: [1.0, 0.78, 0.28], ribbon: [1.0, 0.95, 0.80] },
      { cx: -0.24, cy: -1.16, cz: 0.40, w: 0.27, h: 0.26, d: 0.24, rot: -0.14, body: [0.46, 0.78, 1.0], ribbon: [1.0, 0.98, 1.0] },
      { cx: 0.16, cy: -1.14, cz: 0.42, w: 0.25, h: 0.29, d: 0.23, rot: 0.12, body: [0.24, 0.86, 0.58], ribbon: [1.0, 0.42, 0.54] },
      { cx: 0.56, cy: -1.16, cz: 0.32, w: 0.30, h: 0.25, d: 0.25, rot: -0.24, body: [0.98, 0.34, 0.44], ribbon: [1.0, 0.86, 0.42] }
    ];

    const perGift = Math.floor(GIFT_COUNT / giftDefs.length);
    for (let g = 0; g < giftDefs.length; g++) {
      const def = giftDefs[g];
      const cosR = Math.cos(def.rot);
      const sinR = Math.sin(def.rot);
      const count = g === giftDefs.length - 1 ? GIFT_COUNT - perGift * (giftDefs.length - 1) : perGift;

      for (let i = 0; i < count; i++) {
        const i3 = idx * 3;
        const i4 = idx * 4;
        const seed = rng();

        let lx = 0, ly = 0, lz = 0;
        let isRibbon = false;
        const part = rng();
        if (part < 0.16) {
          isRibbon = true;
          const t = rng() * Math.PI * 2;
          const loopSide = rng() < 0.5 ? -1 : 1;
          lx = loopSide * (0.045 + Math.cos(t) * 0.042);
          ly = def.h * 0.5 + 0.03 + Math.sin(t) * 0.032;
          lz = (rng() - 0.5) * 0.045;
        } else {
          const face = Math.floor(rng() * 5);
          const u = rng() - 0.5;
          const v = rng() - 0.5;
          if (face === 0) {
            lx = u * def.w; ly = v * def.h; lz = def.d * 0.5;
            isRibbon = Math.abs(u) < 0.13 || Math.abs(v) < 0.12;
          } else if (face === 1) {
            lx = u * def.w; ly = def.h * 0.5; lz = v * def.d;
            isRibbon = Math.abs(u) < 0.14 || Math.abs(v) < 0.14;
          } else if (face === 2) {
            lx = -def.w * 0.5; ly = v * def.h; lz = u * def.d;
            isRibbon = Math.abs(u) < 0.13;
          } else if (face === 3) {
            lx = def.w * 0.5; ly = v * def.h; lz = u * def.d;
            isRibbon = Math.abs(u) < 0.13;
          } else {
            lx = (rng() - 0.5) * def.w * 0.92;
            ly = (rng() - 0.5) * def.h * 0.92;
            lz = (rng() - 0.5) * def.d * 0.92;
          }
        }

        const rx = lx * cosR - lz * sinR;
        const rz = lx * sinR + lz * cosR;

        positions[i3] = def.cx + rx + (rng() - 0.5) * 0.012;
        positions[i3 + 1] = def.cy + ly + (rng() - 0.5) * 0.012;
        positions[i3 + 2] = def.cz + rz + (rng() - 0.5) * 0.012;

        const cArr = isRibbon ? def.ribbon : def.body;
        colors[i3] = cArr[0];
        colors[i3 + 1] = cArr[1];
        colors[i3 + 2] = cArr[2];

        meta[i4] = 3;
        meta[i4 + 1] = isRibbon ? 0.95 : 0.45;
        meta[i4 + 2] = seed;
        meta[i4 + 3] = isRibbon ? 4.4 + rng() * 3.6 : 3.4 + rng() * 3.0;

        extra[i4] = 0;
        extra[i4 + 1] = 0.05;
        extra[i4 + 2] = 0;
        extra[i4 + 3] = 0;

        idx++;
      }
    }

    // --- GROUP 4: 4 Magical Glowing Particle Butterflies ---
    const butterflyDefs = [
      { ax: -1.16, ay: 0.30, az: 0.18, scale: 0.058, col: [0.76, 0.62, 1.0] },
      { ax: -1.32, ay: -0.26, az: 0.30, scale: 0.068, col: [1.0, 0.56, 0.82] },
      { ax: 0.88, ay: 0.08, az: 0.32, scale: 0.050, col: [1.0, 0.80, 0.54] },
      { ax: 1.42, ay: 0.28, az: 0.22, scale: 0.095, col: [1.0, 0.94, 0.72] }
    ];

    const perButterfly = Math.floor(BUTTERFLY_COUNT / butterflyDefs.length);
    for (let b = 0; b < butterflyDefs.length; b++) {
      const def = butterflyDefs[b];
      for (let i = 0; i < perButterfly; i++) {
        const i3 = idx * 3;
        const i4 = idx * 4;
        const seed = rng();

        const t = rng() * Math.PI * 12.0;
        const rCurve =
          Math.exp(Math.cos(t)) -
          2.0 * Math.cos(4.0 * t) -
          Math.pow(Math.sin(t / 12.0), 5.0);

        const isOutline = rng() < 0.72;
        const fill = isOutline ? 0.94 + rng() * 0.08 : Math.sqrt(rng()) * 0.92;
        positions[i3] = Math.sin(t) * rCurve * def.scale * fill;
        positions[i3 + 1] = Math.cos(t) * rCurve * def.scale * fill;
        positions[i3 + 2] = (rng() - 0.5) * 0.014;

        colors[i3] = def.col[0];
        colors[i3 + 1] = def.col[1];
        colors[i3 + 2] = def.col[2];

        meta[i4] = 4;
        meta[i4 + 1] = isOutline ? 0.95 : 0.38;
        meta[i4 + 2] = seed;
        meta[i4 + 3] = isOutline ? 3.4 + rng() * 2.8 : 2.2 + rng() * 2.4;

        extra[i4] = def.ax;
        extra[i4 + 1] = def.ay;
        extra[i4 + 2] = def.az;
        extra[i4 + 3] = b;

        idx++;
      }
    }

    // --- GROUP 5A: Rich Falling Snowflakes (3,200) ---
    for (let i = 0; i < SNOW_COUNT; i++) {
      const i3 = idx * 3;
      const i4 = idx * 4;
      const seed = rng();

      positions[i3] = (rng() - 0.5) * 9.6;
      positions[i3 + 1] = (rng() - 0.5) * 4.6;
      positions[i3 + 2] = (rng() - 0.5) * 5.2 - 0.2;

      const tint = rng();
      colors[i3] = 0.92 + tint * 0.08;
      colors[i3 + 1] = 0.96 + tint * 0.04;
      colors[i3 + 2] = 1.0;

      const isBigFlake = rng() < 0.20;
      const isBlizzardBonus = i >= 2200 ? 1.0 : 0.0; // extra 1,000 snowflakes unlocked at Level 5!
      meta[i4] = 5;
      meta[i4 + 1] = 1.0;
      meta[i4 + 2] = seed;
      meta[i4 + 3] = isBigFlake ? 5.8 + rng() * 5.4 : 2.0 + Math.pow(rng(), 1.8) * 3.8;

      extra[i4] = isBlizzardBonus;
      extra[i4 + 1] = 0;
      extra[i4 + 2] = 0;
      extra[i4 + 3] = 0;

      idx++;
    }

    // --- GROUP 5B: Distant Twinkling Night Stars & Firefly Glints (1,400) ---
    for (let i = 0; i < SKY_STAR_COUNT; i++) {
      const i3 = idx * 3;
      const i4 = idx * 4;
      const seed = rng();

      positions[i3] = (rng() - 0.5) * 10.4;
      positions[i3 + 1] = (rng() - 0.35) * 4.4;
      positions[i3 + 2] = -1.2 - rng() * 2.4;

      const isWarm = rng() < 0.20;
      colors[i3] = isWarm ? 1.0 : 0.88 + rng() * 0.12;
      colors[i3 + 1] = isWarm ? 0.92 : 0.93 + rng() * 0.07;
      colors[i3 + 2] = isWarm ? 0.62 : 1.0;

      meta[i4] = 5;
      meta[i4 + 1] = 0.0;
      meta[i4 + 2] = seed;
      meta[i4 + 3] = isWarm ? 3.8 + rng() * 4.5 : 1.8 + Math.pow(rng(), 2.2) * 3.6;

      extra[i4] = 0;
      extra[i4 + 1] = 0;
      extra[i4 + 2] = 0;
      extra[i4 + 3] = 0;

      idx++;
    }

    // --- GROUP 6: Golden Spiral Fairy-Light Garland (Level 1 Decoration!) ---
    const TURNS = 5.0;
    for (let i = 0; i < GARLAND_COUNT; i++) {
      const i3 = idx * 3;
      const i4 = idx * 4;
      const t = i / GARLAND_COUNT;
      const seed = rng();

      const y = -1.10 + t * 1.94;
      const theta = t * TURNS * Math.PI * 2.0 + 0.5;
      const baseR = 1.24 * Math.pow(1.0 - t, 0.86) + 0.05;

      const isCore = rng() < 0.68;
      const spread = isCore ? 0.020 : 0.068;
      const r = Math.max(0.02, baseR + (rng() - 0.5) * spread);

      positions[i3] = Math.cos(theta + (rng() - 0.5) * 0.06) * r;
      positions[i3 + 1] = y + (rng() - 0.5) * spread;
      positions[i3 + 2] = Math.sin(theta + (rng() - 0.5) * 0.06) * r;

      colors[i3] = 1.0;
      colors[i3 + 1] = 0.92;
      colors[i3 + 2] = 0.62;

      meta[i4] = 6;
      meta[i4 + 1] = t;
      meta[i4 + 2] = seed;
      meta[i4 + 3] = isCore ? 5.2 + rng() * 4.0 : 2.8 + rng() * 3.4;

      extra[i4] = isCore ? 0.85 + rng() * 0.15 : 0.25 + rng() * 0.35;
      extra[i4 + 1] = t;
      extra[i4 + 2] = 0;
      extra[i4 + 3] = 0;

      idx++;
    }

    return { TOTAL, positions, colors, meta, extra };
  }

  // ===== 3D Isometric Gift Box Painter (Opening Screen) =====
  function drawIsometricGiftBox(ctx, cx, cy, scale, openProgress, opacity, themeObj, time) {
    if (opacity <= 0.01) return;

    ctx.save();
    ctx.globalAlpha = clamp(opacity, 0, 1);
    ctx.translate(cx, cy);
    ctx.scale(scale, scale);

    // Soft warm glow halo behind box
    const haloGrad = ctx.createRadialGradient(0, 6, 4, 0, 6, 86);
    haloGrad.addColorStop(0, themeObj.boxGlowHex);
    haloGrad.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = haloGrad;
    ctx.beginPath();
    ctx.arc(0, 6, 86, 0, Math.PI * 2);
    ctx.fill();

    const w = 36;
    const d = 15;
    const h = 36;

    // Inner light burst when lid opens
    if (openProgress > 0.02) {
      const burstAlpha = Math.sin(clamp(openProgress, 0, 1) * Math.PI);
      const burstGrad = ctx.createRadialGradient(0, -14, 2, 0, -24, 76 * (0.6 + openProgress));
      burstGrad.addColorStop(0, "rgba(255, 252, 240, " + (0.96 * burstAlpha).toFixed(3) + ")");
      burstGrad.addColorStop(0.45, themeObj.boxGlowHex);
      burstGrad.addColorStop(1, "rgba(255, 210, 110, 0)");
      ctx.fillStyle = burstGrad;
      ctx.beginPath();
      ctx.arc(0, -18, 76, 0, Math.PI * 2);
      ctx.fill();
    }

    // Box Left face
    ctx.beginPath();
    ctx.moveTo(-w, -6);
    ctx.lineTo(0, d - 6);
    ctx.lineTo(0, d - 6 + h);
    ctx.lineTo(-w, -6 + h);
    ctx.closePath();
    const leftGrad = ctx.createLinearGradient(-w, -6, 0, h);
    leftGrad.addColorStop(0, "#eef5fc");
    leftGrad.addColorStop(1, "#cbd8ea");
    ctx.fillStyle = leftGrad;
    ctx.fill();

    // Box Right face
    ctx.beginPath();
    ctx.moveTo(0, d - 6);
    ctx.lineTo(w, -6);
    ctx.lineTo(w, -6 + h);
    ctx.lineTo(0, d - 6 + h);
    ctx.closePath();
    const rightGrad = ctx.createLinearGradient(0, -6, w, h);
    rightGrad.addColorStop(0, "#ffffff");
    rightGrad.addColorStop(1, "#dde7f5");
    ctx.fillStyle = rightGrad;
    ctx.fill();

    if (openProgress > 0.01) {
      ctx.beginPath();
      ctx.moveTo(-w, -6);
      ctx.lineTo(0, -d - 6);
      ctx.lineTo(w, -6);
      ctx.lineTo(0, d - 6);
      ctx.closePath();
      ctx.fillStyle = "#fff4cf";
      ctx.fill();
    }

    // Vertical Ribbons
    const rw = 5.8;
    ctx.beginPath();
    ctx.moveTo(-w * 0.5 - rw, -6 + d * 0.5 - rw * 0.4);
    ctx.lineTo(-w * 0.5 + rw, -6 + d * 0.5 + rw * 0.4);
    ctx.lineTo(-w * 0.5 + rw, -6 + d * 0.5 + rw * 0.4 + h);
    ctx.lineTo(-w * 0.5 - rw, -6 + d * 0.5 - rw * 0.4 + h);
    ctx.closePath();
    ctx.fillStyle = themeObj.ribbonDarkHex;
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(w * 0.5 - rw, -6 + d * 0.5 + rw * 0.4);
    ctx.lineTo(w * 0.5 + rw, -6 + d * 0.5 - rw * 0.4);
    ctx.lineTo(w * 0.5 + rw, -6 + d * 0.5 - rw * 0.4 + h);
    ctx.lineTo(w * 0.5 - rw, -6 + d * 0.5 + rw * 0.4 + h);
    ctx.closePath();
    ctx.fillStyle = themeObj.ribbonHex;
    ctx.fill();

    // Lid
    ctx.save();
    const liftY = -easeOutCubic(openProgress) * 38;
    const liftX = easeOutCubic(openProgress) * 5;
    const lidTilt = -easeOutCubic(openProgress) * 0.24;
    ctx.translate(liftX, liftY);
    ctx.rotate(lidTilt);

    const lw = w + 3.4;
    const ld = d + 1.5;
    const lh = 12;
    const lidTopY = -12;

    ctx.beginPath();
    ctx.moveTo(-lw, lidTopY);
    ctx.lineTo(0, lidTopY + ld);
    ctx.lineTo(0, lidTopY + ld + lh);
    ctx.lineTo(-lw, lidTopY + lh);
    ctx.closePath();
    ctx.fillStyle = "#e7f0fa";
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(0, lidTopY + ld);
    ctx.lineTo(lw, lidTopY);
    ctx.lineTo(lw, lidTopY + lh);
    ctx.lineTo(0, lidTopY + ld + lh);
    ctx.closePath();
    ctx.fillStyle = "#ffffff";
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(0, lidTopY - ld);
    ctx.lineTo(lw, lidTopY);
    ctx.lineTo(0, lidTopY + ld);
    ctx.lineTo(-lw, lidTopY);
    ctx.closePath();
    ctx.fillStyle = "#ffffff";
    ctx.fill();

    ctx.strokeStyle = themeObj.ribbonHex;
    ctx.lineWidth = 7.4;
    ctx.beginPath();
    ctx.moveTo(-lw * 0.5, lidTopY - ld * 0.5);
    ctx.lineTo(lw * 0.5, lidTopY + ld * 0.5);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(lw * 0.5, lidTopY - ld * 0.5);
    ctx.lineTo(-lw * 0.5, lidTopY + ld * 0.5);
    ctx.stroke();

    ctx.fillStyle = themeObj.ribbonDarkHex;
    ctx.fillRect(-lw * 0.5 - 3.8, lidTopY + ld * 0.5 - 1, 7.6, lh);
    ctx.fillStyle = themeObj.ribbonHex;
    ctx.fillRect(lw * 0.5 - 3.8, lidTopY + ld * 0.5 - 1, 7.6, lh);

    // Satin Bow
    const bowY = lidTopY - 2;
    ctx.save();
    ctx.translate(0, bowY);
    ctx.rotate(Math.sin(time * 2.2) * 0.03);

    ctx.strokeStyle = themeObj.ribbonLightHex;
    ctx.lineWidth = 4.8;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.bezierCurveTo(-19, -20, -29, -2, -2, 2);
    ctx.stroke();

    ctx.strokeStyle = themeObj.ribbonHex;
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.bezierCurveTo(-17, -17, -25, -2, -2, 2);
    ctx.stroke();

    ctx.strokeStyle = themeObj.ribbonLightHex;
    ctx.lineWidth = 4.8;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.bezierCurveTo(19, -20, 29, -2, 2, 2);
    ctx.stroke();

    ctx.strokeStyle = themeObj.ribbonHex;
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.bezierCurveTo(17, -17, 25, -2, 2, 2);
    ctx.stroke();

    ctx.strokeStyle = themeObj.ribbonHex;
    ctx.lineWidth = 3.2;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(-2, 2);
    ctx.quadraticCurveTo(-10, 9, -15, 12);
    ctx.moveTo(2, 2);
    ctx.quadraticCurveTo(10, 9, 15, 12);
    ctx.stroke();

    ctx.fillStyle = themeObj.ribbonLightHex;
    ctx.beginPath();
    ctx.ellipse(0, 0, 5.4, 4.0, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.restore();
    ctx.restore();
  }

  // ===== Hanging Custom Ornament Painter (Placed when tapping tree!) =====
  function drawHangingOrnament(ctx, item, time) {
    const age = Math.min(1, item.age / 0.45);
    const pop = easeOutCubic(age);
    const sway = Math.sin(time * 2.4 + item.phase) * 0.08;
    const pulse = 0.88 + 0.12 * Math.sin(time * 3.8 + item.phase);

    ctx.save();
    ctx.translate(item.x, item.y);
    ctx.rotate(sway);
    ctx.scale(pop * item.scale, pop * item.scale);

    // Glowing halo
    const glow = ctx.createRadialGradient(0, 0, 1, 0, 0, 22);
    glow.addColorStop(0, item.glow);
    glow.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, 22 * pulse, 0, Math.PI * 2);
    ctx.fill();

    if (item.kind === "bauble") {
      // Gold hook cap
      ctx.fillStyle = "#ffe28a";
      ctx.fillRect(-2.5, -10.5, 5, 3.2);
      // Glossy Christmas bauble sphere
      const ballGrad = ctx.createRadialGradient(-3, -3, 1, 0, 0, 9);
      ballGrad.addColorStop(0, "#ffffff");
      ballGrad.addColorStop(0.32, item.color);
      ballGrad.addColorStop(1, item.darkColor);
      ctx.fillStyle = ballGrad;
      ctx.beginPath();
      ctx.arc(0, 0, 8.2, 0, Math.PI * 2);
      ctx.fill();
    } else if (item.kind === "star") {
      ctx.fillStyle = item.color;
      ctx.shadowColor = item.color;
      ctx.shadowBlur = 12;
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const ang = -Math.PI / 2 + (i * Math.PI) / 5;
        const r = i % 2 === 0 ? 10 : 4.2;
        if (i === 0) ctx.moveTo(Math.cos(ang) * r, Math.sin(ang) * r);
        else ctx.lineTo(Math.cos(ang) * r, Math.sin(ang) * r);
      }
      ctx.closePath();
      ctx.fill();
    } else if (item.kind === "heart") {
      ctx.fillStyle = item.color;
      ctx.shadowColor = item.color;
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.moveTo(0, 5.5);
      ctx.bezierCurveTo(-9, -1, -9, -8.5, -4, -8.5);
      ctx.bezierCurveTo(-1, -8.5, 0, -5.5, 0, -4.5);
      ctx.bezierCurveTo(0, -5.5, 1, -8.5, 4, -8.5);
      ctx.bezierCurveTo(9, -8.5, 9, -1, 0, 5.5);
      ctx.closePath();
      ctx.fill();
    } else {
      // Crystal snowflake ornament
      ctx.strokeStyle = "#ffffff";
      ctx.shadowColor = "#9ae8ff";
      ctx.shadowBlur = 10;
      ctx.lineWidth = 1.6;
      ctx.lineCap = "round";
      for (let k = 0; k < 6; k++) {
        const a = (k * Math.PI) / 3;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(a) * 9, Math.sin(a) * 9);
        ctx.stroke();
      }
    }

    ctx.restore();
  }

  class NoelSceneEngine {
    constructor(glCanvas, overlayCanvas, initialTheme) {
      this.glCanvas = glCanvas;
      this.overlayCanvas = overlayCanvas;
      this.overlayCtx = overlayCanvas.getContext("2d");

      this.themeName = THEMES[initialTheme] ? initialTheme : "emerald";
      this.theme = THEMES[this.themeName];

      this.width = window.innerWidth;
      this.height = window.innerHeight;
      this.dpr = Math.min(window.devicePixelRatio || 1, 2);

      // Opening gift -> tree state
      this.opened = false;
      this.openElapsed = 0;

      // Progressive decoration level (0..5) + smooth animation trackers
      this.decorLevel = 0;
      this.garlandAnim = 0;
      this.lightsAnim = 0;
      this.butterflyAnim = 0;
      this.starAuraAnim = 0;
      this.magicSnowAnim = 0;

      this.globalTime = 0;
      this.pulseAge = 99;
      this.lastFrameTime = performance.now();

      this.targetParallax = { x: 0, y: 0 };
      this.parallax = { x: 0, y: 0 };

      // 2D foreground snow, bursts, and user-placed hanging ornaments!
      this.fgSnow = [];
      this.burstParticles = [];
      this.hungOrnaments = [];

      this.webglReady = false;
      this.initWebGL();
      this.resize();
      this.initForegroundSnow();
      this.bindEvents();
      this.startLoop();
    }

    setTheme(themeName) {
      if (THEMES[themeName]) {
        this.themeName = themeName;
        this.theme = THEMES[themeName];
      }
    }

    openGift() {
      this.opened = true;
      this.openElapsed = 0;
      this.decorLevel = 0;
      this.garlandAnim = 0;
      this.lightsAnim = 0;
      this.butterflyAnim = 0;
      this.starAuraAnim = 0;
      this.magicSnowAnim = 0;
      this.hungOrnaments = [];
      this.triggerTapBurst(this.width * 0.5, this.height * 0.49);
    }

    resetToGift() {
      this.opened = false;
      this.openElapsed = 0;
      this.decorLevel = 0;
      this.garlandAnim = 0;
      this.lightsAnim = 0;
      this.butterflyAnim = 0;
      this.starAuraAnim = 0;
      this.magicSnowAnim = 0;
      this.hungOrnaments = [];
    }

    isOpened() {
      return this.opened;
    }

    getDecorLevel() {
      return this.decorLevel;
    }

    // Check if a screen point falls inside the Christmas tree triangle so ornaments hang naturally on the tree!
    clampPointToTree(clientX, clientY) {
      const cx = this.width * 0.5;
      const topY = this.height * 0.30;
      const bottomY = this.height * 0.80;
      const maxHalfW = Math.min(this.width * 0.23, this.height * 0.28);

      let y = clientY;
      let x = clientX;
      const inVertical = y >= topY && y <= bottomY;
      const t = clamp((y - topY) / Math.max(1, bottomY - topY), 0, 1);
      const allowedHalfW = Math.max(18, t * maxHalfW);

      if (!inVertical || Math.abs(x - cx) > allowedHalfW) {
        // Pick a lovely balanced spot directly on the tree branches
        const randT = 0.16 + Math.random() * 0.76;
        y = topY + randT * (bottomY - topY);
        x = cx + (Math.random() * 2 - 1) * randT * maxHalfW * 0.82;
      }
      return { x, y };
    }

    addDecorationAt(clientX, clientY) {
      if (!this.opened) return 0;

      if (this.decorLevel < 5) {
        this.decorLevel++;
      }

      // Hang 1-2 pretty sparkling ornaments right onto the tree!
      const ornamentStyles = [
        { kind: "bauble", color: "#ff4f6e", darkColor: "#9e1934", glow: "rgba(255, 85, 118, 0.55)" },
        { kind: "bauble", color: "#ffd859", darkColor: "#a87414", glow: "rgba(255, 218, 92, 0.58)" },
        { kind: "bauble", color: "#60e6ff", darkColor: "#197fa3", glow: "rgba(96, 230, 255, 0.55)" },
        { kind: "star", color: "#ffe785", darkColor: "#c49421", glow: "rgba(255, 232, 130, 0.65)" },
        { kind: "heart", color: "#ff7eb8", darkColor: "#b52f6e", glow: "rgba(255, 126, 184, 0.62)" },
        { kind: "snowflake", color: "#ffffff", darkColor: "#9ee6ff", glow: "rgba(170, 235, 255, 0.60)" }
      ];

      const spot = this.clampPointToTree(clientX, clientY);
      const style = ornamentStyles[(this.hungOrnaments.length + Math.floor(Math.random() * 2)) % ornamentStyles.length];
      this.hungOrnaments.push({
        x: spot.x,
        y: spot.y,
        kind: style.kind,
        color: style.color,
        darkColor: style.darkColor,
        glow: style.glow,
        scale: 0.82 + Math.random() * 0.42,
        phase: Math.random() * Math.PI * 2,
        age: 0
      });

      if (this.hungOrnaments.length > 42) {
        this.hungOrnaments.shift();
      }

      this.triggerTapBurst(spot.x, spot.y);
      return this.decorLevel;
    }

    triggerTapBurst(screenX, screenY) {
      this.pulseAge = 0;
      const cx = typeof screenX === "number" ? screenX : this.width * 0.5;
      const cy = typeof screenY === "number" ? screenY : this.height * 0.52;
      const palette = this.theme.burstColors;

      for (let i = 0; i < 40; i++) {
        const ang = Math.random() * Math.PI * 2;
        const speed = 50 + Math.random() * 190;
        this.burstParticles.push({
          x: cx + (Math.random() - 0.5) * 32,
          y: cy + (Math.random() - 0.5) * 32,
          vx: Math.cos(ang) * speed,
          vy: Math.sin(ang) * speed - 45,
          r: 1.6 + Math.random() * 3.2,
          life: 0,
          maxLife: 0.85 + Math.random() * 0.85,
          color: palette[Math.floor(Math.random() * palette.length)]
        });
      }
    }

    initForegroundSnow() {
      this.fgSnow = [];
      for (let i = 0; i < 85; i++) {
        this.fgSnow.push({
          x: Math.random() * this.width,
          y: Math.random() * this.height,
          r: 1.4 + Math.pow(Math.random(), 1.8) * 4.4,
          vy: 22 + Math.random() * 44,
          vx: -8 + Math.random() * 18,
          phase: Math.random() * Math.PI * 2,
          alpha: 0.25 + Math.random() * 0.55,
          bonus: i >= 55
        });
      }
    }

    initWebGL() {
      const gl = this.glCanvas.getContext("webgl", {
        alpha: true,
        antialias: false,
        premultipliedAlpha: true,
        powerPreference: "high-performance"
      });

      if (!gl) {
        console.warn("WebGL unavailable, using 2D fallback.");
        return;
      }

      this.gl = gl;
      this.particleProgram = createProgram(gl, PARTICLE_VERT, PARTICLE_FRAG);
      this.blurProgram = createProgram(gl, QUAD_VERT, BLUR_FRAG);
      this.compositeProgram = createProgram(gl, QUAD_VERT, COMPOSITE_FRAG);

      if (!this.particleProgram || !this.blurProgram || !this.compositeProgram) {
        return;
      }

      const data = buildSceneParticles();
      this.particleCount = data.TOTAL;

      this.bufPos = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.bufPos);
      gl.bufferData(gl.ARRAY_BUFFER, data.positions, gl.STATIC_DRAW);

      this.bufColor = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.bufColor);
      gl.bufferData(gl.ARRAY_BUFFER, data.colors, gl.STATIC_DRAW);

      this.bufMeta = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.bufMeta);
      gl.bufferData(gl.ARRAY_BUFFER, data.meta, gl.STATIC_DRAW);

      this.bufExtra = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.bufExtra);
      gl.bufferData(gl.ARRAY_BUFFER, data.extra, gl.STATIC_DRAW);

      this.quadBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.quadBuf);
      gl.bufferData(
        gl.ARRAY_BUFFER,
        new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
        gl.STATIC_DRAW
      );

      const p = this.particleProgram;
      this.pLoc = {
        aPos: gl.getAttribLocation(p, "aPos"),
        aColor: gl.getAttribLocation(p, "aColor"),
        aMeta: gl.getAttribLocation(p, "aMeta"),
        aExtra: gl.getAttribLocation(p, "aExtra"),
        uTime: gl.getUniformLocation(p, "uTime"),
        uAspect: gl.getUniformLocation(p, "uAspect"),
        uPixelRatio: gl.getUniformLocation(p, "uPixelRatio"),
        uViewportH: gl.getUniformLocation(p, "uViewportH"),
        uParallax: gl.getUniformLocation(p, "uParallax"),
        uIntro: gl.getUniformLocation(p, "uIntro"),
        uGarlandProgress: gl.getUniformLocation(p, "uGarlandProgress"),
        uLightsBoost: gl.getUniformLocation(p, "uLightsBoost"),
        uButterflyReveal: gl.getUniformLocation(p, "uButterflyReveal"),
        uStarAura: gl.getUniformLocation(p, "uStarAura"),
        uMagicSnow: gl.getUniformLocation(p, "uMagicSnow"),
        uPulseWave: gl.getUniformLocation(p, "uPulseWave"),
        uPulsePower: gl.getUniformLocation(p, "uPulsePower"),
        uFoliageDeep: gl.getUniformLocation(p, "uFoliageDeep"),
        uFoliageMid: gl.getUniformLocation(p, "uFoliageMid"),
        uFoliageTip: gl.getUniformLocation(p, "uFoliageTip"),
        uStarCore: gl.getUniformLocation(p, "uStarCore"),
        uStarGlow: gl.getUniformLocation(p, "uStarGlow"),
        uGarlandCore: gl.getUniformLocation(p, "uGarlandCore"),
        uGarlandGlow: gl.getUniformLocation(p, "uGarlandGlow")
      };

      const b = this.blurProgram;
      this.bLoc = {
        aPos: gl.getAttribLocation(b, "aPos"),
        uTex: gl.getUniformLocation(b, "uTex"),
        uDir: gl.getUniformLocation(b, "uDir")
      };

      const c = this.compositeProgram;
      this.cLoc = {
        aPos: gl.getAttribLocation(c, "aPos"),
        uScene: gl.getUniformLocation(c, "uScene"),
        uBloom: gl.getUniformLocation(c, "uBloom"),
        uBloomStrength: gl.getUniformLocation(c, "uBloomStrength"),
        uBgCenter: gl.getUniformLocation(c, "uBgCenter"),
        uBgEdge: gl.getUniformLocation(c, "uBgEdge")
      };

      this.webglReady = true;
    }

    initFBOs() {
      if (!this.webglReady) return;
      const gl = this.gl;
      const w = Math.max(2, Math.floor(this.width * this.dpr));
      const h = Math.max(2, Math.floor(this.height * this.dpr));
      const bw = Math.max(2, Math.floor(w * 0.36));
      const bh = Math.max(2, Math.floor(h * 0.36));

      this.destroyFBOs();
      this.sceneFBO = createFBO(gl, w, h);
      this.bloomFBO1 = createFBO(gl, bw, bh);
      this.bloomFBO2 = createFBO(gl, bw, bh);
    }

    destroyFBOs() {
      if (!this.gl) return;
      const gl = this.gl;
      [this.sceneFBO, this.bloomFBO1, this.bloomFBO2].forEach((obj) => {
        if (!obj) return;
        gl.deleteTexture(obj.tex);
        gl.deleteFramebuffer(obj.fbo);
      });
      this.sceneFBO = this.bloomFBO1 = this.bloomFBO2 = null;
    }

    resize() {
      this.width = window.innerWidth;
      this.height = window.innerHeight;
      this.dpr = Math.min(window.devicePixelRatio || 1, 2);

      this.glCanvas.width = Math.floor(this.width * this.dpr);
      this.glCanvas.height = Math.floor(this.height * this.dpr);

      this.overlayCanvas.width = Math.floor(this.width * this.dpr);
      this.overlayCanvas.height = Math.floor(this.height * this.dpr);
      this.overlayCtx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

      if (this.webglReady) {
        this.initFBOs();
      }
    }

    bindEvents() {
      window.addEventListener("resize", () => this.resize());
      window.addEventListener("pointermove", (e) => {
        const nx = (e.clientX / Math.max(1, this.width)) * 2 - 1;
        const ny = (e.clientY / Math.max(1, this.height)) * 2 - 1;
        this.targetParallax.x = clamp(nx, -1, 1);
        this.targetParallax.y = clamp(ny, -1, 1);
      });
    }

    project3DToScreen(x, y, z) {
      const camYaw = this.parallax.x * 0.20;
      const camPitch = -0.07 + this.parallax.y * 0.09;
      const cy = Math.cos(camYaw);
      const sy = Math.sin(camYaw);
      const cp = Math.cos(camPitch);
      const sp = Math.sin(camPitch);

      const rx = cy * x + sy * z;
      const rz1 = -sy * x + cy * z;
      const ry = cp * y + sp * rz1;
      const rz = -sp * y + cp * rz1;

      const vx = rx;
      const vy = ry - 0.14;
      const vz = rz - 3.95;

      const aspect = this.width / Math.max(1, this.height);
      const fovScale = 2.18 * Math.min(1.0, aspect * 1.06);
      const depth = Math.max(0.35, -vz);

      const clipX = (vx / aspect) * (fovScale / depth);
      const clipY = vy * (fovScale / depth);

      return {
        x: (clipX * 0.5 + 0.5) * this.width,
        y: (0.5 - clipY * 0.5) * this.height
      };
    }

    renderWebGL() {
      if (!this.webglReady || !this.sceneFBO) return;
      const gl = this.gl;
      const th = this.theme;

      const introProgress = this.opened
        ? easeOutCubic(clamp((this.openElapsed - 0.55) / 2.2, 0, 1))
        : 0.0;
      const pulseWave = this.pulseAge < 1.8 ? -0.15 + (this.pulseAge / 1.55) * 1.45 : -2.0;
      const pulsePower = this.pulseAge < 1.8 ? Math.sin(clamp(this.pulseAge / 1.8, 0, 1) * Math.PI) : 0.0;

      gl.bindFramebuffer(gl.FRAMEBUFFER, this.sceneFBO.fbo);
      gl.viewport(0, 0, this.sceneFBO.width, this.sceneFBO.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);

      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);

      gl.useProgram(this.particleProgram);

      gl.bindBuffer(gl.ARRAY_BUFFER, this.bufPos);
      gl.enableVertexAttribArray(this.pLoc.aPos);
      gl.vertexAttribPointer(this.pLoc.aPos, 3, gl.FLOAT, false, 0, 0);

      gl.bindBuffer(gl.ARRAY_BUFFER, this.bufColor);
      gl.enableVertexAttribArray(this.pLoc.aColor);
      gl.vertexAttribPointer(this.pLoc.aColor, 3, gl.FLOAT, false, 0, 0);

      gl.bindBuffer(gl.ARRAY_BUFFER, this.bufMeta);
      gl.enableVertexAttribArray(this.pLoc.aMeta);
      gl.vertexAttribPointer(this.pLoc.aMeta, 4, gl.FLOAT, false, 0, 0);

      gl.bindBuffer(gl.ARRAY_BUFFER, this.bufExtra);
      gl.enableVertexAttribArray(this.pLoc.aExtra);
      gl.vertexAttribPointer(this.pLoc.aExtra, 4, gl.FLOAT, false, 0, 0);

      gl.uniform1f(this.pLoc.uTime, this.globalTime);
      gl.uniform1f(this.pLoc.uAspect, this.width / Math.max(1, this.height));
      gl.uniform1f(this.pLoc.uPixelRatio, this.dpr);
      gl.uniform1f(this.pLoc.uViewportH, this.height);
      gl.uniform2f(this.pLoc.uParallax, this.parallax.x, this.parallax.y);

      gl.uniform1f(this.pLoc.uIntro, introProgress);
      gl.uniform1f(this.pLoc.uGarlandProgress, easeInOutCubic(this.garlandAnim));
      gl.uniform1f(this.pLoc.uLightsBoost, easeOutCubic(this.lightsAnim));
      gl.uniform1f(this.pLoc.uButterflyReveal, easeOutCubic(this.butterflyAnim));
      gl.uniform1f(this.pLoc.uStarAura, easeOutCubic(this.starAuraAnim));
      gl.uniform1f(this.pLoc.uMagicSnow, easeOutCubic(this.magicSnowAnim));
      gl.uniform1f(this.pLoc.uPulseWave, pulseWave);
      gl.uniform1f(this.pLoc.uPulsePower, pulsePower);

      gl.uniform3fv(this.pLoc.uFoliageDeep, th.foliageDeep);
      gl.uniform3fv(this.pLoc.uFoliageMid, th.foliageMid);
      gl.uniform3fv(this.pLoc.uFoliageTip, th.foliageTip);
      gl.uniform3fv(this.pLoc.uStarCore, th.starCore);
      gl.uniform3fv(this.pLoc.uStarGlow, th.starGlow);
      gl.uniform3fv(this.pLoc.uGarlandCore, th.garlandCore);
      gl.uniform3fv(this.pLoc.uGarlandGlow, th.garlandGlow);

      gl.drawArrays(gl.POINTS, 0, this.particleCount);

      gl.disableVertexAttribArray(this.pLoc.aPos);
      gl.disableVertexAttribArray(this.pLoc.aColor);
      gl.disableVertexAttribArray(this.pLoc.aMeta);
      gl.disableVertexAttribArray(this.pLoc.aExtra);
      gl.disable(gl.BLEND);

      // Multi-pass Gaussian Bloom
      gl.useProgram(this.blurProgram);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.quadBuf);
      gl.enableVertexAttribArray(this.bLoc.aPos);
      gl.vertexAttribPointer(this.bLoc.aPos, 2, gl.FLOAT, false, 0, 0);
      gl.activeTexture(gl.TEXTURE0);
      gl.uniform1i(this.bLoc.uTex, 0);

      const bw = this.bloomFBO1.width;
      const bh = this.bloomFBO1.height;

      gl.bindFramebuffer(gl.FRAMEBUFFER, this.bloomFBO1.fbo);
      gl.viewport(0, 0, bw, bh);
      gl.bindTexture(gl.TEXTURE_2D, this.sceneFBO.tex);
      gl.uniform2f(this.bLoc.uDir, 1.8 / bw, 0.0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

      gl.bindFramebuffer(gl.FRAMEBUFFER, this.bloomFBO2.fbo);
      gl.bindTexture(gl.TEXTURE_2D, this.bloomFBO1.tex);
      gl.uniform2f(this.bLoc.uDir, 0.0, 1.8 / bh);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

      gl.bindFramebuffer(gl.FRAMEBUFFER, this.bloomFBO1.fbo);
      gl.bindTexture(gl.TEXTURE_2D, this.bloomFBO2.tex);
      gl.uniform2f(this.bLoc.uDir, 3.4 / bw, 0.0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

      gl.bindFramebuffer(gl.FRAMEBUFFER, this.bloomFBO2.fbo);
      gl.bindTexture(gl.TEXTURE_2D, this.bloomFBO1.tex);
      gl.uniform2f(this.bLoc.uDir, 0.0, 3.4 / bh);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

      // Composite onto Screen
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, this.glCanvas.width, this.glCanvas.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);

      gl.useProgram(this.compositeProgram);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.quadBuf);
      gl.enableVertexAttribArray(this.cLoc.aPos);
      gl.vertexAttribPointer(this.cLoc.aPos, 2, gl.FLOAT, false, 0, 0);

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.sceneFBO.tex);
      gl.uniform1i(this.cLoc.uScene, 0);

      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, this.bloomFBO2.tex);
      gl.uniform1i(this.cLoc.uBloom, 1);

      gl.uniform1f(this.cLoc.uBloomStrength, 1.08 + 0.16 * this.starAuraAnim);
      gl.uniform3fv(this.cLoc.uBgCenter, th.bgCenter);
      gl.uniform3fv(this.cLoc.uBgEdge, th.bgEdge);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }

    renderOverlay(dt) {
      const ctx = this.overlayCtx;
      const w = this.width;
      const h = this.height;
      ctx.clearRect(0, 0, w, h);

      const cx = w * 0.5;
      const unitScale = clamp(Math.min(w, h) / 720, 0.58, 1.32);

      // 1) Opening 3D Gift Box (before open & during opening animation)
      if (!this.opened) {
        const bob = Math.sin(this.globalTime * 2.2) * 5;
        drawIsometricGiftBox(
          ctx,
          cx,
          h * 0.48 + bob,
          1.15 * unitScale,
          0,
          1,
          this.theme,
          this.globalTime
        );
      } else if (this.openElapsed < 1.75) {
        const t = this.openElapsed;
        let shakeX = 0;
        if (t < 0.30) {
          shakeX = Math.sin(t * 46) * 3.8 * (1 - t / 0.30);
        }
        const openP = clamp((t - 0.26) / 0.85, 0, 1);
        const dropY = easeInOutCubic(clamp((t - 0.65) / 0.95, 0, 1)) * (h * 0.10);
        const boxOpacity = 1 - smoothstep(1.05, 1.68, t);
        const boxScale = (1.15 - openP * 0.22) * unitScale;

        drawIsometricGiftBox(
          ctx,
          cx + shakeX,
          h * 0.48 + dropY,
          boxScale,
          openP,
          boxOpacity,
          this.theme,
          this.globalTime
        );
      }

      // 2) Radiant Rotating Golden Starburst Halo at Level 4+
      if (this.opened && this.starAuraAnim > 0.02) {
        const starPt = this.project3DToScreen(0, 0.98, 0);
        const aura = easeOutCubic(this.starAuraAnim);
        ctx.save();
        ctx.translate(starPt.x, starPt.y);
        ctx.globalAlpha = aura * (0.58 + 0.18 * Math.sin(this.globalTime * 3.0));

        const halo = ctx.createRadialGradient(0, 0, 2, 0, 0, 62 * unitScale);
        halo.addColorStop(0, "rgba(255, 250, 220, 0.95)");
        halo.addColorStop(0.35, "rgba(255, 212, 96, 0.45)");
        halo.addColorStop(1, "rgba(255, 212, 96, 0)");
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(0, 0, 62 * unitScale, 0, Math.PI * 2);
        ctx.fill();

        // Delicate rotating 4-ray diamond flare
        ctx.rotate(this.globalTime * 0.35);
        ctx.strokeStyle = "rgba(255, 248, 210, 0.72)";
        ctx.lineWidth = 1.6;
        for (let r = 0; r < 4; r++) {
          const ang = (r * Math.PI) / 2;
          const len = (r % 2 === 0 ? 44 : 32) * unitScale;
          ctx.beginPath();
          ctx.moveTo(Math.cos(ang) * -len, Math.sin(ang) * -len);
          ctx.lineTo(Math.cos(ang) * len, Math.sin(ang) * len);
          ctx.stroke();
        }
        ctx.restore();
      }

      // 3) User-Placed Hanging Twinkling Ornaments on the Tree
      if (this.opened) {
        for (let i = 0; i < this.hungOrnaments.length; i++) {
          const item = this.hungOrnaments[i];
          item.age += dt;
          drawHangingOrnament(ctx, item, this.globalTime);
        }
      }

      // 4) Foreground Soft Drifting Bokeh Snowflakes
      for (let i = 0; i < this.fgSnow.length; i++) {
        const f = this.fgSnow[i];
        if (f.bonus && this.magicSnowAnim < 0.05) continue;

        f.y += f.vy * dt * (1 + 0.2 * this.magicSnowAnim);
        f.x += (f.vx + Math.sin(this.globalTime * 0.9 + f.phase) * 18) * dt;

        if (f.y > h + 10) {
          f.y = -10;
          f.x = Math.random() * w;
        }
        if (f.x < -12) f.x = w + 12;
        if (f.x > w + 12) f.x = -12;

        const a = f.bonus ? f.alpha * this.magicSnowAnim : f.alpha;
        const g = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, f.r * 1.9);
        g.addColorStop(0, "rgba(255, 255, 255, " + a.toFixed(3) + ")");
        g.addColorStop(0.55, "rgba(225, 242, 255, " + (a * 0.45).toFixed(3) + ")");
        g.addColorStop(1, "rgba(225, 242, 255, 0)");

        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r * 1.9, 0, Math.PI * 2);
        ctx.fill();
      }

      // 5) Tap Celebratory Sparkle Bursts
      for (let i = this.burstParticles.length - 1; i >= 0; i--) {
        const p = this.burstParticles[i];
        p.life += dt;
        if (p.life >= p.maxLife) {
          this.burstParticles.splice(i, 1);
          continue;
        }
        p.vy += 85 * dt;
        p.vx *= 0.985;
        p.x += p.vx * dt;
        p.y += p.vy * dt;

        const alpha = 1 - p.life / p.maxLife;
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.fillStyle = p.color;
        ctx.shadowColor = p.color;
        ctx.shadowBlur = 10;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r * (0.4 + 0.6 * alpha), 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    startLoop() {
      const tick = (now) => {
        const dt = Math.min(0.05, (now - this.lastFrameTime) / 1000);
        this.lastFrameTime = now;

        this.globalTime += dt;
        if (this.opened) {
          this.openElapsed += dt;
        }
        if (this.pulseAge < 5.0) {
          this.pulseAge += dt;
        }

        // Smoothly animate each unlocked decoration layer!
        if (this.decorLevel >= 1) this.garlandAnim = Math.min(1, this.garlandAnim + dt * 0.55);
        if (this.decorLevel >= 2) this.lightsAnim = Math.min(1, this.lightsAnim + dt * 1.15);
        if (this.decorLevel >= 3) this.butterflyAnim = Math.min(1, this.butterflyAnim + dt * 0.85);
        if (this.decorLevel >= 4) this.starAuraAnim = Math.min(1, this.starAuraAnim + dt * 1.1);
        if (this.decorLevel >= 5) this.magicSnowAnim = Math.min(1, this.magicSnowAnim + dt * 0.8);

        this.parallax.x += (this.targetParallax.x - this.parallax.x) * Math.min(1, dt * 4.2);
        this.parallax.y += (this.targetParallax.y - this.parallax.y) * Math.min(1, dt * 4.2);

        this.renderWebGL();
        this.renderOverlay(dt);

        requestAnimationFrame(tick);
      };

      requestAnimationFrame(tick);
    }
  }

  global.NoelSceneEngine = NoelSceneEngine;
})(window);
