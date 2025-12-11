
export const IMAGE_URLS = [
  {
    name: "The Great Wave off Kanagawa",
    url: "https://upload.wikimedia.org/wikipedia/commons/thumb/0/0d/Great_Wave_off_Kanagawa2.jpg/800px-Great_Wave_off_Kanagawa2.jpg",
  },
  {
    name: "Sunflowers (Vincent van Gogh)",
    url: "https://upload.wikimedia.org/wikipedia/commons/thumb/4/46/Vincent_Willem_van_Gogh_127.jpg/800px-Vincent_Willem_van_Gogh_127.jpg",
  },
  {
    name: "The Starry Night (Vincent van Gogh)",
    url: "https://upload.wikimedia.org/wikipedia/commons/thumb/e/ea/Van_Gogh_-_Starry_Night_-_Google_Art_Project.jpg/800px-Van_Gogh_-_Starry_Night_-_Google_Art_Project.jpg",
  },
  {
    name: "Water Lilies (Claude Monet)",
    url: "https://upload.wikimedia.org/wikipedia/commons/thumb/1/19/Claude_Monet_-_Water_Lilies_-_Google_Art_Project.jpg/800px-Claude_Monet_-_Water_Lilies_-_Google_Art_Project.jpg",
  },
  {
    name: "The Scream (Edvard Munch)",
    url: "https://upload.wikimedia.org/wikipedia/commons/thumb/c/c5/Edvard_Munch%2C_1893%2C_The_Scream%2C_oil%2C_tempera_and_pastel_on_cardboard%2C_91_x_73.5_cm%2C_National_Gallery_of_Norway.jpg/800px-Edvard_Munch%2C_1893%2C_The_Scream%2C_oil%2C_tempera_and_pastel_on_cardboard%2C_91_x_73.5_cm%2C_National_Gallery_of_Norway.jpg",
  },
];

// Using the masterpiece images themselves inside the fireworks as requested
export const PORTRAIT_URLS = [
  "https://upload.wikimedia.org/wikipedia/commons/thumb/0/0d/Great_Wave_off_Kanagawa2.jpg/800px-Great_Wave_off_Kanagawa2.jpg", 
  "https://upload.wikimedia.org/wikipedia/commons/thumb/4/46/Vincent_Willem_van_Gogh_127.jpg/800px-Vincent_Willem_van_Gogh_127.jpg",
  "https://upload.wikimedia.org/wikipedia/commons/thumb/e/ea/Van_Gogh_-_Starry_Night_-_Google_Art_Project.jpg/800px-Van_Gogh_-_Starry_Night_-_Google_Art_Project.jpg",
  "https://upload.wikimedia.org/wikipedia/commons/thumb/1/19/Claude_Monet_-_Water_Lilies_-_Google_Art_Project.jpg/800px-Claude_Monet_-_Water_Lilies_-_Google_Art_Project.jpg",
  "https://upload.wikimedia.org/wikipedia/commons/thumb/c/c5/Edvard_Munch%2C_1893%2C_The_Scream%2C_oil%2C_tempera_and_pastel_on_cardboard%2C_91_x_73.5_cm%2C_National_Gallery_of_Norway.jpg/800px-Edvard_Munch%2C_1893%2C_The_Scream%2C_oil%2C_tempera_and_pastel_on_cardboard%2C_91_x_73.5_cm%2C_National_Gallery_of_Norway.jpg",
];

export const ARTIST_INFO = [
  { zh: "葛饰北斋", en: "Katsushika Hokusai" },
  { zh: "文森特·梵高", en: "Vincent van Gogh" },
  { zh: "文森特·梵高", en: "Vincent van Gogh" },
  { zh: "克劳德·莫奈", en: "Claude Monet" },
  { zh: "爱德华·蒙克", en: "Edvard Munch" },
];

export const PARTICLE_COUNT = 60000;
export const SIZE = 200;

// GLSL Vertex Shader
export const vertexShader = `
uniform float uTime;
uniform float uMixFactor; // 0.0 = Image, 1.0 = Planet Mode
uniform vec3 uHandPosition;
uniform float uHandActive;
uniform int uImageIndex; // 0=Earth, 1=Sun, 2=Saturn, 3+=Galaxy
uniform float uFistActive; // 0.0 = Open Palm, 1.0 = Fist (Fireworks)
uniform sampler2D uPortraitTexture; // The masterpiece texture
uniform float uImageAspectRatio; // Width / Height of the masterpiece

attribute vec3 targetPosition;
attribute vec3 targetColor;
attribute float aIsExtra; // 0.0 = Image, 1.0 = Galaxy/Explosion, 2.0 = Inner Firework
attribute float aSize;    // Individual particle size
attribute vec2 aPortraitUV; // Coordinates for the portrait

varying vec3 vColor;

// Simplex Noise
vec3 permute(vec3 x) { return mod(((x*34.0)+1.0)*x, 289.0); }
float snoise(vec2 v){
  const vec4 C = vec4(0.211324865405187, 0.366025403784439,
           -0.577350269189626, 0.024390243902439);
  vec2 i  = floor(v + dot(v, C.yy) );
  vec2 x0 = v -   i + dot(i, C.xx);
  vec2 i1;
  i1 = (x0.x > x0.y) ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
  vec4 x12 = x0.xyxy + C.xxzz;
  x12.xy -= i1;
  i = mod(i, 289.0);
  vec3 p = permute( permute( i.y + vec3(0.0, i1.y, 1.0 ))
  + i.x + vec3(0.0, i1.x, 1.0 ));
  vec3 m = max(0.5 - vec3(dot(x0,x0), dot(x12.xy,x12.xy), dot(x12.zw,x12.zw)), 0.0);
  m = m*m ;
  m = m*m ;
  vec3 x = 2.0 * fract(p * C.www) - 1.0;
  vec3 h = abs(x) - 0.5;
  vec3 ox = floor(x + 0.5);
  vec3 a0 = x - ox;
  m *= 1.79284291400159 - 0.85373472095314 * ( a0*a0 + h*h );
  vec3 g;
  g.x  = a0.x  * x0.x  + h.x  * x0.y;
  g.yz = a0.yz * x12.xz + h.yz * x12.yw;
  return 130.0 * dot(m, g);
}

void main() {
  vec3 pos = targetPosition;
  float sizeMod = 1.0;
  
  // -- 1. DETERMINE TARGET PLANET SHAPE --
  vec3 spherePos = vec3(0.0);
  float phi = (pos.x / 200.0) * 3.14159 * 2.0;
  float theta = (pos.y / 200.0) * 3.14159 + 1.57;
  float r = 24.0; 

  if (uImageIndex == 0) { // EARTH (2x size -> r=40.0)
      r = 40.0; 
      spherePos = vec3(r * sin(theta) * cos(phi), r * sin(theta) * sin(phi), r * cos(theta));
  } else if (uImageIndex == 1) { // SUN (2x size -> r=50.0)
      r = 50.0; 
      r += snoise(pos.xy * 0.05 + uTime) * 20.0; // Increased noise amplitude for scale
      spherePos = vec3(r * sin(theta) * cos(phi), r * sin(theta) * sin(phi), r * cos(theta));
  } else if (uImageIndex == 2) { // SATURN (2x size)
      bool isRing = abs(pos.y) < 30.0 && abs(pos.x) > 50.0;
      if (isRing) {
         float ringR = length(pos.xy) * 0.4 + 50.0; // Scaled up ring
         float ringA = atan(pos.y, pos.x) + uTime * 0.5;
         spherePos = vec3(ringR * cos(ringA), ringR * sin(ringA), snoise(pos.xy * 0.1) * 2.0);
      } else {
         r = 32.0; // Scaled up planet (16 * 2)
         spherePos = vec3(r * sin(theta) * cos(phi), r * sin(theta) * sin(phi), r * cos(theta));
      }
  } else {
       vec3 toHand = uHandPosition - pos;
       vec3 dir = normalize(toHand);
       vec3 tangent = cross(dir, vec3(0.0, 0.0, 1.0));
       spherePos = (dir * 2.0 + tangent * 1.5) * 5.0; 
  }
  
  float rot = uTime * 0.5;
  float c = cos(rot);
  float s = sin(rot);
  spherePos = vec3(spherePos.x * c - spherePos.z * s, spherePos.y, spherePos.x * s + spherePos.z * c);

  // -- 2. COLOR GENERATION --
  vec3 baseColor = targetColor;
  vec3 planetColor = baseColor;
  float nColor = snoise(pos.xy * 0.02 + uTime * 0.1);
  
  if (uImageIndex == 0) {
      if (aIsExtra < 0.5) {
          planetColor = mix(vec3(0.0, 0.4, 0.8), vec3(0.1, 0.6, 0.2), step(0.1, nColor)); 
      }
  } else if (uImageIndex == 1) {
      planetColor = mix(vec3(1.0, 0.5, 0.0), vec3(1.0, 0.9, 0.2), nColor * 0.5 + 0.5);
  } else if (uImageIndex == 2) {
      planetColor = mix(vec3(0.1, 0.1, 0.6), vec3(0.5, 0.8, 1.0), abs(nColor));
  }
  
  float colorMix = max(uMixFactor * 0.8, uFistActive);
  vColor = mix(baseColor, planetColor, colorMix);
  vColor += vec3(0.25) * uMixFactor;
  vColor += vec3(0.8, 0.6, 0.2) * uFistActive;

  // -- 3. POSITION LOGIC --
  float n1 = snoise(vec2(pos.x * 0.01 + uTime * 0.2, pos.y * 0.01));
  vec3 noiseVec = vec3(n1, snoise(vec2(pos.x*0.02, pos.y*0.02)), 0.0) * 30.0;
  vec3 finalPos = pos + noiseVec;
  
  if (uHandActive > 0.5 || uFistActive > 0.0) {
      vec3 pPos = uHandPosition + spherePos;
      
      if (uFistActive > 0.01) {
          if (aIsExtra > 1.5) {
             // == INNER FIREWORKS + MASTERPIECE FORMATION ==
             float progress = fract(uTime * 0.3);
             
             // Explosion Logic
             vec3 dir = normalize(pos - uHandPosition);
             if (length(dir) < 0.1) dir = vec3(0.0, 1.0, 0.0);
             dir += vec3(n1, snoise(pos.yz*5.0), snoise(pos.zx*5.0)) * 0.8;
             dir = normalize(dir);
             
             float burstRadius = 150.0 * sin(min(progress * 4.0, 1.57)); 
             vec3 burstPos = uHandPosition + dir * burstRadius;
             
             // -- Masterpiece Logic (Respecting Aspect Ratio) --
             float baseScale = 250.0;
             float pWidth, pHeight;
             
             if (uImageAspectRatio > 1.0) {
                 // Landscape: Width is base, Height is reduced
                 pWidth = baseScale;
                 pHeight = baseScale / uImageAspectRatio;
             } else {
                 // Portrait: Height is base, Width is reduced
                 pHeight = baseScale;
                 pWidth = baseScale * uImageAspectRatio;
             }
             
             vec3 portraitPos = uHandPosition + vec3(
                 (aPortraitUV.x - 0.5) * pWidth, 
                 (aPortraitUV.y - 0.5) * pHeight,
                 0.0
             );
             
             float morph = smoothstep(0.35, 0.55, progress);
             pPos = mix(burstPos, portraitPos, morph);
             
             vec4 texColor = texture2D(uPortraitTexture, aPortraitUV);
             vColor = mix(vColor, texColor.rgb * 1.8, morph); 
             
             float alpha = 1.0 - smoothstep(0.9, 1.0, progress);
             vColor *= alpha;
             
             sizeMod = 6.0; 
             pPos = mix(uHandPosition, pPos, uFistActive);

          } else {
             // Outer Explosion
             vec3 direction = normalize(targetPosition); 
             if (length(direction) < 0.1) direction = vec3(0.0, 0.0, 1.0);
             direction += vec3(n1, snoise(pos.yz), snoise(pos.zx));
             direction = normalize(direction);
             vec3 burst = uHandPosition + direction * (100.0 + 800.0 * uFistActive);
             pPos = mix(pPos, burst, smoothstep(0.0, 0.5, uFistActive));
          }
      }
      finalPos = mix(finalPos, pPos, uMixFactor);
  }

  if (aIsExtra > 0.5 && aIsExtra < 1.5) {
      if (uMixFactor < 0.05) {
          gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
          gl_PointSize = 0.0;
          return;
      }
      if (uFistActive < 0.1) {
          vec3 randomOffset = targetPosition; 
          float radius = length(randomOffset.xy);
          float angle = atan(randomOffset.y, randomOffset.x);
          float speed = 2.0 / (radius * 0.05 + 0.1); 
          float currentAngle = angle + uTime * speed * 0.2;
          vec3 orbitPos = vec3(cos(currentAngle) * radius, sin(currentAngle) * radius, randomOffset.z + sin(uTime + radius)*10.0);
          vec3 swarmPos = uHandPosition + orbitPos * (0.5 + 2.0 * uMixFactor);
          finalPos = swarmPos;
      }
  }

  vec4 mvPosition = modelViewMatrix * vec4(finalPos, 1.0);
  float finalSize = 0.0;
  if (uFistActive > 0.0 && aIsExtra > 1.5) {
      finalSize = 3.0 * sizeMod + 2.0; 
  } else {
      finalSize = aSize * sizeMod + 2.0 * uMixFactor + 10.0 * uFistActive;
  }
  gl_PointSize = finalSize * (300.0 / -mvPosition.z);
  gl_Position = projectionMatrix * mvPosition;
}
`;

export const fragmentShader = `
varying vec3 vColor;
void main() {
  vec2 cxy = 2.0 * gl_PointCoord - 1.0;
  float r = dot(cxy, cxy);
  if (r > 1.0) discard;
  gl_FragColor = vec4(vColor, 1.0);
}
`;
