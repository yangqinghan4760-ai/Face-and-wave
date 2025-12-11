
import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { IMAGE_URLS, PORTRAIT_URLS, ARTIST_INFO, PARTICLE_COUNT, SIZE, vertexShader, fragmentShader } from '../constants';
import { ImageDataStore, HandState, WindowWithMediaPipe } from '../types';

const loadAndExtractImage = (src: string, name: string): Promise<ImageDataStore> => {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "Anonymous";
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        canvas.width = SIZE;
        canvas.height = SIZE;
        if (!ctx) { reject(new Error("Canvas context not available")); return; }

        const aspectRatio = img.width / img.height;
        let drawWidth = SIZE;
        let drawHeight = SIZE;
        let offsetX = 0;
        let offsetY = 0;

        if (aspectRatio > 1) {
          drawHeight = SIZE / aspectRatio;
          offsetY = (SIZE - drawHeight) / 2;
        } else {
          drawWidth = SIZE * aspectRatio;
          offsetX = (SIZE - drawWidth) / 2;
        }

        ctx.fillStyle = "#000000";
        ctx.fillRect(0, 0, SIZE, SIZE);
        ctx.drawImage(img, offsetX, offsetY, drawWidth, drawHeight);

        const data = ctx.getImageData(0, 0, SIZE, SIZE);
        resolve({ name, width: SIZE, height: SIZE, pixels: data.data });
      } catch (err) { reject(err); }
    };
    img.onerror = () => reject(new Error(`Failed to load image: ${name}`));
    img.src = src;
  });
};

const VanGoghParticles: React.FC = () => {
  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const labelRef = useRef<HTMLDivElement>(null);
  
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [currentImageIndex, setCurrentImageIndex] = useState(0);
  const [handState, setHandState] = useState<HandState>(HandState.UNKNOWN);
  const [loadedCount, setLoadedCount] = useState(0);
  
  const imageDataCache = useRef<ImageDataStore[]>([]);
  const portraitTexturesRef = useRef<THREE.Texture[]>([]);
  const aspectRatiosRef = useRef<number[]>([]); // Store original aspect ratios
  const currentImageIndexRef = useRef(0); 
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const materialRef = useRef<THREE.ShaderMaterial | null>(null);
  const geometryRef = useRef<THREE.BufferGeometry | null>(null);
  const bgMeshRef = useRef<THREE.Mesh | null>(null); 
  const animationFrameRef = useRef<number>(0);
  
  const targetMixFactor = useRef<number>(0);
  const currentMixFactor = useRef<number>(0);
  const handPositionRef = useRef<THREE.Vector3>(new THREE.Vector3(0, 0, 0));
  const handActiveRef = useRef<boolean>(false);
  const wasHandActiveRef = useRef<boolean>(false);
  const fistActiveRef = useRef<boolean>(false);
  const currentFistFactor = useRef<number>(0);

  useEffect(() => {
    let mounted = true;
    const init = async () => {
      try {
        const results: ImageDataStore[] = [];
        for (const img of IMAGE_URLS) {
            try {
                const data = await loadAndExtractImage(img.url, img.name);
                results.push(data);
                if (mounted) setLoadedCount(c => c + 1);
            } catch (e) { console.warn(`Failed to load ${img.name}`, e); }
        }
        
        const textureLoader = new THREE.TextureLoader();
        const textures: THREE.Texture[] = [];
        const ratios: number[] = [];
        
        for (const url of PORTRAIT_URLS) {
            try {
                const tex = await textureLoader.loadAsync(url);
                textures.push(tex);
                // Calculate and store aspect ratio
                const ratio = tex.image.width / tex.image.height;
                ratios.push(ratio);
            } catch (e) {
                console.warn(`Failed to load portrait ${url}`, e);
                textures.push(textures.length > 0 ? textures[textures.length - 1] : new THREE.Texture());
                ratios.push(1.0);
            }
        }
        portraitTexturesRef.current = textures;
        aspectRatiosRef.current = ratios;

        if (!mounted) return;
        if (results.length === 0) throw new Error("No masterpieces could be loaded.");
        
        imageDataCache.current = results;
        initThree();
        setIsLoading(false);
      } catch (e: any) {
        if (mounted) { setError(e.message || "Failed to load artistic data."); setIsLoading(false); }
      }
    };
    init();

    return () => {
      mounted = false;
      if (animationFrameRef.current) cancelAnimationFrame(animationFrameRef.current);
      if (rendererRef.current) rendererRef.current.dispose();
    };
  }, []);

  useEffect(() => {
    if (isLoading || error) return;
    let handsInstance: any = null;
    let cameraInstance: any = null;
    let pollingInterval: any = null;
    const setupMediaPipe = () => {
      const w = window as unknown as WindowWithMediaPipe;
      if (!w.Hands || !w.Camera || !videoRef.current) return false;
      try {
          const hands = new w.Hands({ locateFile: (file: string) => `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}` });
          hands.setOptions({ maxNumHands: 1, modelComplexity: 1, minDetectionConfidence: 0.5, minTrackingConfidence: 0.5 });
          hands.onResults(onHandsResults);
          const camera = new w.Camera(videoRef.current, {
            onFrame: async () => { if (videoRef.current && hands) await hands.send({ image: videoRef.current }); },
            width: 640, height: 480,
          });
          camera.start();
          handsInstance = hands; cameraInstance = camera;
          return true;
      } catch (err) { console.error("MediaPipe Init Error:", err); return false; }
    };
    if (!setupMediaPipe()) { pollingInterval = setInterval(() => { if (setupMediaPipe()) clearInterval(pollingInterval); }, 500); }
    return () => { if (pollingInterval) clearInterval(pollingInterval); if (handsInstance) handsInstance.close(); if (cameraInstance && cameraInstance.stop) cameraInstance.stop(); };
  }, [isLoading, error]);

  const createTextureFromData = (dataStore: ImageDataStore) => {
      const texture = new THREE.DataTexture(new Uint8Array(dataStore.pixels.buffer), dataStore.width, dataStore.height, THREE.RGBAFormat);
      texture.needsUpdate = true;
      return texture;
  };

  const initThree = () => {
    if (!containerRef.current) return;
    const scene = new THREE.Scene();
    sceneRef.current = scene;
    const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 1000);
    camera.position.z = 300;
    cameraRef.current = camera;
    const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setClearColor(0x000000, 0);
    containerRef.current.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    const bgGeometry = new THREE.PlaneGeometry(window.innerWidth * 1.5, 60); 
    const bgMaterial = new THREE.MeshBasicMaterial({ map: createTextureFromData(imageDataCache.current[0]), transparent: true, opacity: 0.15, depthWrite: false });
    const bgMesh = new THREE.Mesh(bgGeometry, bgMaterial);
    bgMesh.position.z = -50; 
    bgMeshRef.current = bgMesh;
    scene.add(bgMesh);

    const geometry = new THREE.BufferGeometry();
    const positions = new Float32Array(PARTICLE_COUNT * 3);
    const colors = new Float32Array(PARTICLE_COUNT * 3);
    const extras = new Float32Array(PARTICLE_COUNT);
    const sizes = new Float32Array(PARTICLE_COUNT);
    const portraitUVs = new Float32Array(PARTICLE_COUNT * 2);
    
    updateGeometryData(positions, colors, extras, sizes, portraitUVs, imageDataCache.current[0]);

    geometry.setAttribute('targetPosition', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('targetColor', new THREE.BufferAttribute(colors, 3));
    geometry.setAttribute('aIsExtra', new THREE.BufferAttribute(extras, 1));
    geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geometry.setAttribute('aPortraitUV', new THREE.BufferAttribute(portraitUVs, 2));
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometryRef.current = geometry;

    const material = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uMixFactor: { value: 0 }, 
        uHandPosition: { value: new THREE.Vector3(0, 0, 0) },
        uHandActive: { value: 0 },
        uImageIndex: { value: 0 },
        uFistActive: { value: 0 },
        uPortraitTexture: { value: portraitTexturesRef.current[0] || new THREE.Texture() },
        uImageAspectRatio: { value: aspectRatiosRef.current[0] || 1.0 }
      },
      vertexShader,
      fragmentShader,
      transparent: true,
      depthWrite: false, 
      blending: THREE.NormalBlending,
    });
    materialRef.current = material;
    const points = new THREE.Points(geometry, material);
    scene.add(points);
    window.addEventListener('resize', handleResize);
    animate();
  };

  const updateGeometryData = (
    positions: Float32Array, colors: Float32Array, extras: Float32Array, sizes: Float32Array, portraitUVs: Float32Array, imgData: ImageDataStore
  ) => {
    const width = SIZE, height = SIZE;
    const startX = -width / 2, startY = height / 2;
    let particleIndex = 0;
    
    // Pass 1: Count Image particles vs Extra particles
    // Standard image filling
    let ptr = 0;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = (y * width + x) * 4;
        const a = imgData.pixels[i + 3] / 255;
        if (a > 0.1) {
             particleIndex++;
        } else {
             particleIndex++; // Still occupies a slot (hidden)
        }
      }
    }
    
    // Remaining particles are "Extras".
    // We need to know how many of these will be "Core Fireworks" to size the grid.
    let remaining = PARTICLE_COUNT - particleIndex;
    let coreCount = 0;
    
    // Simulate randomness to count core particles
    // We must use a deterministic seed or just iterate to count
    // Since Math.random is not seedable, we'll do the assignment in one go, 
    // BUT we need to know the total count to set the grid size correctly.
    // Hack: We'll assume a specific ratio for "Core" particles or just iterate twice with a custom random logic.
    // Easier: Just count them in a first loop using a deterministic check based on index? 
    // No, randomness is fine if we just collect the indices first.
    
    // REVISED STRATEGY: Two-pass logic is hard with Math.random().
    // Instead, we will iterate the remaining slots, decide which is core, store that decision, then assign UVs.
    
    let extraTypeMap = new Uint8Array(remaining); // 0=Galaxy, 1=Core
    for(let k=0; k<remaining; k++) {
        if(Math.random() > 0.92) {
            extraTypeMap[k] = 1;
            coreCount++;
        } else {
            extraTypeMap[k] = 0;
        }
    }
    
    const gridSide = Math.ceil(Math.sqrt(coreCount)); // Perfect grid size
    
    // --- REAL GENERATION ---
    particleIndex = 0;
    ptr = 0;
    
    // 1. IMAGE PARTICLES
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = (y * width + x) * 4;
        const r = imgData.pixels[i]/255, g = imgData.pixels[i+1]/255, b = imgData.pixels[i+2]/255, a = imgData.pixels[i+3]/255;
        extras[particleIndex] = 0.0;
        portraitUVs[particleIndex * 2] = 0;
        if (a > 0.1) {
            positions[ptr] = startX + x; positions[ptr+1] = startY - y; positions[ptr+2] = 0;
            colors[ptr] = r; colors[ptr+1] = g; colors[ptr+2] = b;
            sizes[particleIndex] = 3.0 + Math.random() * 2.0; 
        } else {
            positions[ptr] = 0; positions[ptr+1] = 0; positions[ptr+2] = 5000;
            sizes[particleIndex] = 0;
        }
        ptr += 3; particleIndex++;
      }
    }

    // 2. EXTRA PARTICLES
    let extraIdx = 0;
    let innerFireworkIdx = 0;
    while (particleIndex < PARTICLE_COUNT) {
        const isCore = extraTypeMap[extraIdx] === 1;
        extras[particleIndex] = isCore ? 2.0 : 1.0;

        let r=1, g=1, b=1;
        for(let attempt=0; attempt<5; attempt++) {
            const rx = Math.floor(Math.random()*width), ry = Math.floor(Math.random()*height);
            const ri = (ry*width+rx)*4;
            if(imgData.pixels[ri+3]>20) { r=imgData.pixels[ri]/255; g=imgData.pixels[ri+1]/255; b=imgData.pixels[ri+2]/255; break; }
        }
        colors[ptr] = r; colors[ptr+1] = g; colors[ptr+2] = b;

        if (isCore) {
            sizes[particleIndex] = Math.random(); 
            // Map index to the calculated perfect grid
            const gx = innerFireworkIdx % gridSide;
            const gy = Math.floor(innerFireworkIdx / gridSide);
            
            // Normalize UVs to 0-1 range based on the dynamic grid side
            portraitUVs[particleIndex * 2] = gx / gridSide;
            portraitUVs[particleIndex * 2 + 1] = 1.0 - (gy / gridSide); 
            innerFireworkIdx++;
        } else {
            const sizeRoll = Math.random();
            if (sizeRoll > 0.98) sizes[particleIndex] = 10.0 + Math.random()*10.0;
            else if (sizeRoll > 0.8) sizes[particleIndex] = 6.0 + Math.random()*4.0;
            else sizes[particleIndex] = 2.0 + Math.random()*3.0;
            portraitUVs[particleIndex * 2] = 0; portraitUVs[particleIndex * 2 + 1] = 0;
        }

        const u = Math.random(), v = Math.random();
        const theta = 2 * Math.PI * u, phi = Math.acos(2 * v - 1);
        const radius = 80 + Math.random() * 150; 
        positions[ptr] = radius * Math.sin(phi) * Math.cos(theta);
        positions[ptr+1] = radius * Math.sin(phi) * Math.sin(theta);
        positions[ptr+2] = radius * Math.cos(phi);

        ptr += 3; particleIndex++; extraIdx++;
    }
  };

  const handleResize = () => {
    if (cameraRef.current && rendererRef.current) {
      cameraRef.current.aspect = window.innerWidth / window.innerHeight;
      cameraRef.current.updateProjectionMatrix();
      rendererRef.current.setSize(window.innerWidth, window.innerHeight);
    }
  };

  const isFist = (landmarks: any[]) => {
      if (!landmarks) return false;
      const wrist = landmarks[0];
      const tips = [8, 12, 16, 20];
      let avgDist = 0;
      for (const tipIdx of tips) {
          const dx = landmarks[tipIdx].x - wrist.x, dy = landmarks[tipIdx].y - wrist.y;
          avgDist += Math.sqrt(dx*dx + dy*dy);
      }
      return (avgDist / 4) < 0.22; 
  };

  const onHandsResults = (results: any) => {
    const handsDetected = results.multiHandLandmarks && results.multiHandLandmarks.length > 0;
    if (wasHandActiveRef.current && !handsDetected) { triggerImageSwitch(); setHandState(HandState.UNKNOWN); }
    wasHandActiveRef.current = handsDetected;

    if (handsDetected) {
      const landmarks = results.multiHandLandmarks[0];
      const x = (landmarks[9].x - 0.5) * -2 * (window.innerWidth / window.innerHeight) * 120;
      const y = (landmarks[9].y - 0.5) * -2 * 120;
      handPositionRef.current.set(x, y, 0);
      handActiveRef.current = true;
      if (isFist(landmarks)) { setHandState(HandState.CLOSED); fistActiveRef.current = true; } 
      else { setHandState(HandState.OPEN); fistActiveRef.current = false; }
    } else { handActiveRef.current = false; fistActiveRef.current = false; }
  };

  const triggerImageSwitch = () => {
    if (imageDataCache.current.length <= 1) return;
    setCurrentImageIndex(prev => {
      const next = (prev + 1) % imageDataCache.current.length;
      currentImageIndexRef.current = next; 
      const nextData = imageDataCache.current[next];
      if (bgMeshRef.current) {
          const bgMat = bgMeshRef.current.material as THREE.MeshBasicMaterial;
          if (bgMat.map) bgMat.map.dispose(); 
          bgMat.map = createTextureFromData(nextData);
          bgMat.needsUpdate = true;
      }
      if (geometryRef.current) {
        const positions = geometryRef.current.attributes.targetPosition.array as Float32Array;
        const colors = geometryRef.current.attributes.targetColor.array as Float32Array;
        const extras = geometryRef.current.attributes.aIsExtra.array as Float32Array;
        const sizes = geometryRef.current.attributes.aSize.array as Float32Array;
        const portraitUVs = geometryRef.current.attributes.aPortraitUV.array as Float32Array;
        updateGeometryData(positions, colors, extras, sizes, portraitUVs, nextData);
        geometryRef.current.attributes.targetPosition.needsUpdate = true;
        geometryRef.current.attributes.targetColor.needsUpdate = true;
        geometryRef.current.attributes.aSize.needsUpdate = true;
        geometryRef.current.attributes.aIsExtra.needsUpdate = true;
        geometryRef.current.attributes.aPortraitUV.needsUpdate = true;
      }
      return next;
    });
  };
  
  const tempVec = new THREE.Vector3();

  const animate = () => {
    if (!materialRef.current) return;
    targetMixFactor.current = handActiveRef.current ? 1.0 : 0.0;
    const delta = 0.08; 
    if (currentMixFactor.current < targetMixFactor.current) currentMixFactor.current = Math.min(currentMixFactor.current + delta, 1.0);
    else if (currentMixFactor.current > targetMixFactor.current) currentMixFactor.current = Math.max(currentMixFactor.current - delta, 0.0);

    const targetFist = fistActiveRef.current ? 1.0 : 0.0;
    const fistDelta = 0.1; 
    if (currentFistFactor.current < targetFist) currentFistFactor.current = Math.min(currentFistFactor.current + fistDelta, 1.0);
    else if (currentFistFactor.current > targetFist) currentFistFactor.current = Math.max(currentFistFactor.current - fistDelta, 0.0);

    materialRef.current.uniforms.uTime.value += 0.01;
    materialRef.current.uniforms.uMixFactor.value = currentMixFactor.current;
    materialRef.current.uniforms.uImageIndex.value = currentImageIndexRef.current; 
    materialRef.current.uniforms.uHandActive.value = handActiveRef.current ? 1.0 : 0.0;
    materialRef.current.uniforms.uFistActive.value = currentFistFactor.current;
    materialRef.current.uniforms.uHandPosition.value.lerp(handPositionRef.current, 0.2);
    
    if (portraitTexturesRef.current[currentImageIndexRef.current]) {
        materialRef.current.uniforms.uPortraitTexture.value = portraitTexturesRef.current[currentImageIndexRef.current];
        materialRef.current.uniforms.uImageAspectRatio.value = aspectRatiosRef.current[currentImageIndexRef.current] || 1.0;
    }
    
    if (labelRef.current && cameraRef.current) {
        tempVec.copy(handPositionRef.current);
        tempVec.y -= 130.0; 
        tempVec.project(cameraRef.current);
        const x = (tempVec.x * .5 + .5) * window.innerWidth;
        const y = -(tempVec.y * .5 - .5) * window.innerHeight;
        labelRef.current.style.transform = `translate(${x}px, ${y}px)`;
        labelRef.current.style.opacity = currentFistFactor.current > 0.5 ? '1' : '0';
        
        const info = ARTIST_INFO[currentImageIndexRef.current];
        if (info && labelRef.current.children.length === 2) {
             (labelRef.current.children[0] as HTMLElement).innerText = info.zh;
             (labelRef.current.children[1] as HTMLElement).innerText = info.en;
        }
    }

    if (rendererRef.current && sceneRef.current && cameraRef.current) {
      rendererRef.current.render(sceneRef.current, cameraRef.current);
    }
    animationFrameRef.current = requestAnimationFrame(animate);
  };

  if (error) return <div className="text-white p-10">{error}</div>;

  return (
    <div className="relative w-full h-screen bg-black overflow-hidden select-none">
      <video ref={videoRef} className="absolute top-0 left-0 w-full h-full object-cover transform -scale-x-100" playsInline muted autoPlay />
      <div className="absolute inset-0 bg-black/60 z-0" />
      <div ref={containerRef} className="absolute inset-0 z-10" />
      <div ref={labelRef} className="absolute top-0 left-0 pointer-events-none z-30 transition-opacity duration-300 opacity-0 flex flex-col items-center justify-center transform -translate-x-1/2">
          <div className="text-yellow-400 font-bold text-2xl font-serif drop-shadow-[0_2px_4px_rgba(0,0,0,0.8)] text-center whitespace-nowrap">Loading...</div>
          <div className="text-white text-lg font-serif italic drop-shadow-[0_2px_4px_rgba(0,0,0,0.8)] text-center whitespace-nowrap">Loading...</div>
      </div>
      <div className="absolute top-0 left-0 w-full h-full pointer-events-none z-20 flex flex-col justify-between p-6">
        <div><h1 className="text-3xl font-bold text-yellow-500 drop-shadow-md font-serif tracking-wider">Masterpiece AR</h1><p className="text-white/80 text-sm mt-1">{isLoading ? "Loading..." : "Open palm: Planet | Fist: Fireworks + Masterpiece"}</p></div>
        {!isLoading && <div className="bg-black/60 backdrop-blur-md p-4 rounded-lg border border-white/20 text-right"><p className="text-xs text-yellow-500 uppercase tracking-widest mb-1">Current</p><h2 className="text-xl text-white font-serif max-w-[200px] leading-tight">{imageDataCache.current[currentImageIndex]?.name}</h2></div>}
      </div>
    </div>
  );
};

export default VanGoghParticles;
