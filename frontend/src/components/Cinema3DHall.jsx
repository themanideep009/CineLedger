import React, { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  Eye,
  Camera,
  Maximize2,
  Sparkles,
  RotateCw,
  Layers,
  Tv,
  ZoomIn,
  ZoomOut,
  RefreshCw,
} from 'lucide-react';

/* =========================================================================
   3D CINEMA AUDITORIUM GEOMETRY CONSTANTS
   ========================================================================= */
const ROWS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
const COLS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

// Spacing & Dimensions
const SEAT_WIDTH = 0.54;
const SEAT_DEPTH = 0.56;
const AISLE_GAP = 0.72; // Center aisle between seat 5 and 6
const ROW_SPACING = 1.28;
const ROW_RISE = 0.38; // Stadium rake height step per row
const SCREEN_Z = -3.8;
const SCREEN_WIDTH = 13.5;
const SCREEN_HEIGHT = 5.2;
const SCREEN_CURVE_RADIUS = 16.0;

// Category tier info with rich cinema velvet colors
const getSeatTier = (row) => {
  if (['A', 'B'].includes(row)) {
    return {
      name: 'VIP Recliner Suite',
      color: '#f59e0b',
      baseHex: 0xd97706, // Warm Cognac / Amber Velvet
      emissiveHex: 0x78350f,
      emissiveIntensity: 0.32,
      trimHex: 0xfbbf24,
      priceMultiplier: 1.4,
    };
  }
  if (['C', 'D', 'E'].includes(row)) {
    return {
      name: 'Prime IMAX Sweetspot',
      color: '#10b981',
      baseHex: 0x059669, // Rich Emerald / Jade Velvet
      emissiveHex: 0x064e3b,
      emissiveIntensity: 0.32,
      trimHex: 0x34d399,
      priceMultiplier: 1.15,
    };
  }
  return {
    name: 'Standard Executive',
    color: '#38bdf8',
    baseHex: 0x2563eb, // Royal Sapphire / Indigo Velvet
    emissiveHex: 0x1e3a8a,
    emissiveIntensity: 0.32,
    trimHex: 0x60a5fa,
    priceMultiplier: 1.0,
  };
};

export const Cinema3DHall = ({
  show,
  selectedSeats = [],
  onToggleSeat,
  hoveredSeat,
  setHoveredSeat,
}) => {
  const containerRef = useRef(null);
  const canvasRef = useRef(null);

  // Three.js instances ref
  const engineRef = useRef({
    scene: null,
    camera: null,
    renderer: null,
    controls: null,
    seatsMap: new Map(), // seatCode -> Mesh Group
    screenMesh: null,
    animId: null,
    targetCamPos: null,
    targetLookAt: null,
    isTransitioning: false,
    raycaster: new THREE.Raycaster(),
    mouse: new THREE.Vector2(),
    mouseDownPos: { x: 0, y: 0 },
  });

  const [activePreset, setActivePreset] = useState('OVERVIEW'); // 'OVERVIEW', 'POV', 'STAGE', 'TOP'
  const [currentPovSeat, setCurrentPovSeat] = useState(null);
  const [autoRotate, setAutoRotate] = useState(false);
  const [hudInfo, setHudInfo] = useState(null);
  const [isMaxZoom, setIsMaxZoom] = useState(false);

  const autoRotateRef = useRef(false);
  const activePresetRef = useRef('OVERVIEW');
  const isMaxZoomRef = useRef(false);

  useEffect(() => {
    autoRotateRef.current = autoRotate;
  }, [autoRotate]);

  useEffect(() => {
    activePresetRef.current = activePreset;
  }, [activePreset]);

  const bookedSeats = useMemo(() => show?.bookedSeats || [], [show?.bookedSeats]);
  const movieTitle = show?.movieId?.title || show?.movie?.title || 'CineLedger Premiere';

  // Calculate World Position of any seat
  const getSeatPosition = useCallback((row, col) => {
    const rowIdx = ROWS.indexOf(row);
    const colIdx = col - 1;

    // Split left (1-5) and right (6-10) with center aisle
    let xOffset = (colIdx - 4.5) * (SEAT_WIDTH + 0.16);
    if (col > 5) xOffset += AISLE_GAP * 0.5;
    else xOffset -= AISLE_GAP * 0.5;

    const yPos = rowIdx * ROW_RISE + 0.35;
    const zPos = 2.0 + rowIdx * ROW_SPACING;

    return new THREE.Vector3(xOffset, yPos, zPos);
  }, []);

  /* -------------------------------------------------------------------------
     Generate Row Badge Canvas Texture (A, B, C...)
     ------------------------------------------------------------------------- */
  const createRowBadgeSprite = (letter) => {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');

    // Circular badge
    ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
    ctx.beginPath();
    ctx.arc(64, 64, 52, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#10b981';
    ctx.lineWidth = 6;
    ctx.stroke();

    // Letter
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 58px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(letter, 64, 66);

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.SpriteMaterial({ map: texture, transparent: true });
    const sprite = new THREE.Sprite(mat);
    sprite.scale.set(0.65, 0.65, 1);
    return sprite;
  };

  /* -------------------------------------------------------------------------
     Generate Crisp 3D Seat Code Badge Sprite (e.g. "A1", "D5", "H10")
     ------------------------------------------------------------------------- */
  const createSeatNumberSprite = (seatCode, trimColor) => {
    const canvas = document.createElement('canvas');
    canvas.width = 72;
    canvas.height = 40;
    const ctx = canvas.getContext('2d');

    // Rounded pill background
    ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
    ctx.roundRect(3, 3, 66, 34, 10);
    ctx.fill();

    ctx.strokeStyle = trimColor || '#10b981';
    ctx.lineWidth = 3;
    ctx.stroke();

    // High contrast seat code
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 22px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(seatCode, 36, 20);

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.SpriteMaterial({ map: texture, transparent: true });
    const sprite = new THREE.Sprite(mat);
    sprite.scale.set(0.26, 0.14, 1);
    return sprite;
  };

  /* -------------------------------------------------------------------------
     Generate 3D Floating Screen Header Sign ("MAIN CINEMA SCREEN")
     ------------------------------------------------------------------------- */
  const createScreenHeaderSprite = () => {
    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 160;
    const ctx = canvas.getContext('2d');

    // Rounded neon badge
    ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
    ctx.roundRect(10, 10, 1004, 140, 28);
    ctx.fill();

    ctx.strokeStyle = '#10b981';
    ctx.lineWidth = 6;
    ctx.stroke();

    // Glowing indicator dot
    ctx.fillStyle = '#34d399';
    ctx.beginPath();
    ctx.arc(75, 80, 16, 0, Math.PI * 2);
    ctx.fill();

    // Sign Title
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 48px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('🎬 CINELEDGER MAIN CINEMA SCREEN', 530, 80);

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.SpriteMaterial({ map: texture, transparent: true });
    const sprite = new THREE.Sprite(mat);
    sprite.scale.set(7.5, 1.2, 1);
    return sprite;
  };

  /* -------------------------------------------------------------------------
     Generate Authentic Screen Texture with Official CineLedger Logo
     ------------------------------------------------------------------------- */
  const createScreenCanvasTexture = useCallback((title) => {
    const canvas = document.createElement('canvas');
    canvas.width = 2048;
    canvas.height = 900;
    const ctx = canvas.getContext('2d');

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;

    const renderScreenContent = (logoImg = null) => {
      // 1. Deep OLED Cinema Gradient
      const grad = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
      grad.addColorStop(0, '#030712');
      grad.addColorStop(0.35, '#0a1526');
      grad.addColorStop(0.7, '#06201b');
      grad.addColorStop(1, '#020617');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      // Acoustic micro-perforations subtle grid pattern
      ctx.fillStyle = 'rgba(255, 255, 255, 0.02)';
      for (let px = 40; px < canvas.width - 40; px += 24) {
        for (let py = 40; py < canvas.height - 40; py += 24) {
          ctx.fillRect(px, py, 2, 2);
        }
      }

      // 2. Glowing outer frame (Neon Emerald & Cyan)
      ctx.strokeStyle = '#10b981';
      ctx.lineWidth = 14;
      ctx.strokeRect(20, 20, canvas.width - 40, canvas.height - 40);

      // Inner accent frame
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.5)';
      ctx.lineWidth = 4;
      ctx.strokeRect(36, 36, canvas.width - 72, canvas.height - 72);

      // 3. Central Ambient Radial Glow behind the Logo
      const radialGlow = ctx.createRadialGradient(
        canvas.width / 2,
        240,
        30,
        canvas.width / 2,
        240,
        460
      );
      radialGlow.addColorStop(0, 'rgba(16, 185, 129, 0.42)');
      radialGlow.addColorStop(0.5, 'rgba(6, 78, 59, 0.18)');
      radialGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = radialGlow;
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      // 4. Logo Backdrop Glass Pill
      ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
      const pillW = 620;
      const pillH = 170;
      const pillX = canvas.width / 2 - pillW / 2;
      const pillY = 65;
      ctx.beginPath();
      ctx.roundRect(pillX, pillY, pillW, pillH, 28);
      ctx.fill();
      ctx.strokeStyle = 'rgba(16, 185, 129, 0.6)';
      ctx.lineWidth = 3;
      ctx.stroke();

      // 5. Draw Official CineLedger Logo Image or Stylized Vector Emblem
      if (logoImg && logoImg.complete && logoImg.naturalWidth > 0) {
        const logoAspect = logoImg.naturalWidth / logoImg.naturalHeight;
        const targetH = 120;
        const targetW = targetH * logoAspect;
        const logoX = canvas.width / 2 - targetW / 2;
        const logoY = 90;

        ctx.save();
        ctx.shadowColor = '#10b981';
        ctx.shadowBlur = 36;
        ctx.drawImage(logoImg, logoX, logoY, targetW, targetH);
        ctx.restore();
      } else {
        // Fallback Stylized Golden Cinema Emblem
        ctx.save();
        ctx.shadowColor = '#10b981';
        ctx.shadowBlur = 28;
        ctx.fillStyle = '#10b981';
        ctx.beginPath();
        ctx.arc(canvas.width / 2 - 130, 150, 36, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 38px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('CL', canvas.width / 2 - 130, 150);

        ctx.fillStyle = '#ffffff';
        ctx.font = '900 52px sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText('CINE', canvas.width / 2 - 75, 140);
        ctx.fillStyle = '#10b981';
        ctx.fillText('LEDGER', canvas.width / 2 + 55, 140);
        ctx.fillStyle = '#94a3b8';
        ctx.font = '600 16px sans-serif';
        ctx.fillText('SINCE 2026 • TICKETING & BOX OFFICE', canvas.width / 2 - 75, 172);
        ctx.restore();
      }

      // 6. Subtitle & Quality Spec
      ctx.fillStyle = '#34d399';
      ctx.font = 'bold 26px sans-serif';
      ctx.textAlign = 'center';
      ctx.letterSpacing = '5px';
      ctx.fillText('IMMERSIVE 4K LASER IMAX SCREEN • DOLBY ATMOS 7.1.4', canvas.width / 2, 290);

      // 7. Movie Title Feature Banner Box
      ctx.fillStyle = 'rgba(15, 23, 42, 0.95)';
      const bannerW = 1200;
      const bannerH = 110;
      const bannerX = (canvas.width - bannerW) / 2;
      const bannerY = 350;
      ctx.fillRect(bannerX, bannerY, bannerW, bannerH);

      ctx.strokeStyle = '#10b981';
      ctx.lineWidth = 4;
      ctx.strokeRect(bannerX, bannerY, bannerW, bannerH);

      ctx.fillStyle = '#38bdf8';
      ctx.font = 'bold 20px sans-serif';
      ctx.letterSpacing = '3px';
      ctx.fillText('NOW SCREENING', canvas.width / 2, bannerY + 32);

      ctx.fillStyle = '#ffffff';
      ctx.font = '900 50px sans-serif';
      ctx.letterSpacing = '1px';
      ctx.fillText((title || 'PREMIERE SHOW').toUpperCase(), canvas.width / 2, bannerY + 84);

      // 8. Arrow Indicators ("ALL EYES HERE • MAIN SCREEN")
      ctx.fillStyle = '#38bdf8';
      ctx.font = 'bold 28px sans-serif';
      ctx.letterSpacing = '4px';
      ctx.fillText('◀ ◀ ◀   MAIN CINEMA STAGE SCREEN (DIRECT SIGHTLINE)   ▶ ▶ ▶', canvas.width / 2, 530);

      // 9. Interactive Sightline confirmation label
      ctx.fillStyle = '#94a3b8';
      ctx.font = '600 22px sans-serif';
      ctx.letterSpacing = '2px';
      ctx.fillText('OPTIMIZED FOV SIGHTLINE • CERTIFIED PREMIUM THEATRE', canvas.width / 2, 590);

      // 10. Animated-style Dolby Audio Visualizer wavebars at bottom
      ctx.fillStyle = '#10b981';
      const bars = 48;
      const barW = 16;
      const startX = canvas.width / 2 - (bars * (barW + 8)) / 2;
      for (let i = 0; i < bars; i++) {
        const h = 22 + Math.sin(i * 0.28) * 55 + (i % 4) * 12;
        ctx.fillRect(startX + i * (barW + 8), 740 - h / 2, barW, h);
      }

      texture.needsUpdate = true;
    };

    // Initial render
    renderScreenContent();

    // Load actual /logo.png
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.src = '/logo.png';
    img.onload = () => {
      renderScreenContent(img);
    };

    return texture;
  }, []);

  /* -------------------------------------------------------------------------
     Initialize Three.js Auditorium Scene
     ------------------------------------------------------------------------- */
  useEffect(() => {
    if (!containerRef.current || !canvasRef.current) return;

    const width = containerRef.current.clientWidth;
    const height = containerRef.current.clientHeight || 560;

    // 1. Scene with pleasant cinematic dark background
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0a101d);
    // Distance fog so auditorium NEVER disappears on zoom out
    scene.fog = new THREE.Fog(0x0a101d, 50, 200);

    // 2. Camera with large far clipping plane
    const camera = new THREE.PerspectiveCamera(46, width / height, 0.1, 1000);
    camera.position.set(0, 6.8, 14.2);

    // 3. Renderer with balanced tone mapping
    const renderer = new THREE.WebGLRenderer({
      canvas: canvasRef.current,
      antialias: true,
      powerPreference: 'high-performance',
    });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = false; // Disable box self-shadow acne on seats
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;

    // 4. OrbitControls with fixed maxDistance so auditorium never clips or disappears
    const controls = new OrbitControls(camera, canvasRef.current);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.target.set(0, 1.4, 2.5);
    controls.maxPolarAngle = Math.PI / 2 - 0.04;
    controls.minDistance = 2.0;
    controls.maxDistance = 17.5; // Strictly clamped so auditorium remains fully in frame!

    // Store in ref
    const engine = engineRef.current;
    engine.scene = scene;
    engine.camera = camera;
    engine.renderer = renderer;
    engine.controls = controls;

    // 5. Balanced Cinematic Lighting Setup
    // Soft overall ambient light (ensures seats never appear pitch black)
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.9);
    scene.add(ambientLight);

    // Hemisphere light for natural sky/floor balance
    const hemiLight = new THREE.HemisphereLight(0xe2e8f0, 0x1e293b, 0.85);
    scene.add(hemiLight);

    // Audience fill light: placed behind overview camera angle to illuminate seat backs & headrests
    const audienceFillLight = new THREE.DirectionalLight(0xffffff, 0.85);
    audienceFillLight.position.set(0, 8.5, 16.5);
    audienceFillLight.target.position.set(0, 1.5, 5.0);
    scene.add(audienceFillLight);
    scene.add(audienceFillLight.target);

    // Overhead auditorium key light
    const overheadLight = new THREE.DirectionalLight(0xf8fafc, 0.7);
    overheadLight.position.set(0, 12, 6);
    overheadLight.target.position.set(0, 0, 5);
    scene.add(overheadLight);
    scene.add(overheadLight.target);

    // Front fill light from screen towards audience
    const frontFillLight = new THREE.DirectionalLight(0xa7f3d0, 0.5);
    frontFillLight.position.set(0, 4.5, -3.0);
    frontFillLight.target.position.set(0, 1.5, 6.0);
    scene.add(frontFillLight);
    scene.add(frontFillLight.target);

    // Screen projector beam
    const projectorLight = new THREE.SpotLight(0xa7f3d0, 1.6);
    projectorLight.position.set(0, 3.4, SCREEN_Z + 0.5);
    projectorLight.target.position.set(0, 1.5, 6.0);
    projectorLight.angle = Math.PI / 3.0;
    projectorLight.penumbra = 0.85;
    scene.add(projectorLight);
    scene.add(projectorLight.target);

    // Ceiling warm spotlight clusters above tiers
    [2.5, 6.0, 9.5].forEach((zVal) => {
      const downlight = new THREE.PointLight(0xfef08a, 0.55, 9.5);
      downlight.position.set(0, 5.5, zVal);
      scene.add(downlight);
    });

    // Subtle side sconces on walls
    [-8.5, 8.5].forEach((xVal) => {
      [1, 5, 9].forEach((zVal) => {
        const sconce = new THREE.PointLight(0x10b981, 0.65, 7.0);
        sconce.position.set(xVal, 2.5, zVal);
        scene.add(sconce);
      });
    });

    // 6. Auditorium Architecture (Floor, Stadium Tiers, Walls, Stage)
    const floorGeo = new THREE.PlaneGeometry(24, 32);
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0x0b1120,
      roughness: 0.85,
      metalness: 0.1,
    });
    const floorMesh = new THREE.Mesh(floorGeo, floorMat);
    floorMesh.rotation.x = -Math.PI / 2;
    floorMesh.position.set(0, -0.05, 5);
    scene.add(floorMesh);

    // Stadium Tier Steps
    ROWS.forEach((row, rIdx) => {
      const tierWidth = 14.2;
      const tierDepth = ROW_SPACING + 0.08;
      const tierHeight = rIdx * ROW_RISE + 0.1;

      const tierGeo = new THREE.BoxGeometry(tierWidth, tierHeight, tierDepth);
      const tierMat = new THREE.MeshStandardMaterial({
        color: 0x111c2e,
        roughness: 0.8,
        metalness: 0.15,
      });
      const tierMesh = new THREE.Mesh(tierGeo, tierMat);
      tierMesh.position.set(0, tierHeight / 2 - 0.05, 2.0 + rIdx * ROW_SPACING);
      scene.add(tierMesh);

      // Step safety LED strip
      const ledGeo = new THREE.BoxGeometry(tierWidth, 0.02, 0.04);
      const ledMat = new THREE.MeshBasicMaterial({ color: 0x10b981 });
      const ledMesh = new THREE.Mesh(ledGeo, ledMat);
      ledMesh.position.set(0, tierHeight - 0.01, 2.0 + rIdx * ROW_SPACING - tierDepth / 2);
      scene.add(ledMesh);

      // Row Letter Floating Badges at Aisle Ends (Left & Right)
      const leftBadge = createRowBadgeSprite(row);
      leftBadge.position.set(-5.6, tierHeight + 0.5, 2.0 + rIdx * ROW_SPACING);
      scene.add(leftBadge);

      const rightBadge = createRowBadgeSprite(row);
      rightBadge.position.set(5.6, tierHeight + 0.5, 2.0 + rIdx * ROW_SPACING);
      scene.add(rightBadge);
    });

    // Front Stage Platform below the screen
    const stageGeo = new THREE.BoxGeometry(16, 0.45, 3.2);
    const stageMat = new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      roughness: 0.6,
      metalness: 0.2,
    });
    const stageMesh = new THREE.Mesh(stageGeo, stageMat);
    stageMesh.position.set(0, 0.22, SCREEN_Z + 1.2);
    scene.add(stageMesh);

    // Side Acoustic Walls
    const wallMat = new THREE.MeshStandardMaterial({
      color: 0x0c1322,
      roughness: 0.95,
    });
    const lWall = new THREE.Mesh(new THREE.BoxGeometry(0.4, 9, 32), wallMat);
    lWall.position.set(-8.8, 4.5, 5);
    scene.add(lWall);

    const rWall = new THREE.Mesh(new THREE.BoxGeometry(0.4, 9, 32), wallMat);
    rWall.position.set(8.8, 4.5, 5);
    scene.add(rWall);

    // Floating 3D Screen Sign ("MAIN CINEMA SCREEN")
    const headerSign = createScreenHeaderSprite();
    headerSign.position.set(0, 6.4, SCREEN_Z + 0.2);
    scene.add(headerSign);

    // 7. Curved Cinema Screen (IMAX Concave Curve)
    const curveRadius = SCREEN_CURVE_RADIUS;
    const curveAngle = SCREEN_WIDTH / curveRadius;
    const screenGeo = new THREE.CylinderGeometry(
      curveRadius,
      curveRadius,
      SCREEN_HEIGHT,
      64,
      1,
      true,
      Math.PI - curveAngle / 2,
      curveAngle
    );

    // Invert U mapping so texture reads naturally left-to-right from audience
    const uvs = screenGeo.attributes.uv;
    for (let i = 0; i < uvs.count; i++) {
      uvs.setX(i, 1 - uvs.getX(i));
    }
    uvs.needsUpdate = true;

    // Screen Material with CineLedger Official Logo Texture
    const screenTex = createScreenCanvasTexture(movieTitle);
    const screenMat = new THREE.MeshStandardMaterial({
      map: screenTex,
      emissive: 0xffffff,
      emissiveMap: screenTex,
      emissiveIntensity: 0.92,
      roughness: 0.2,
      metalness: 0.05,
      side: THREE.DoubleSide,
    });

    const screenMesh = new THREE.Mesh(screenGeo, screenMat);
    screenMesh.position.set(0, 3.4, SCREEN_Z + curveRadius);
    screenMesh.castShadow = false;
    scene.add(screenMesh);
    engine.screenMesh = screenMesh;

    // Curved Screen Bezel (Outer sleek metallic frame)
    const bezelGeo = new THREE.CylinderGeometry(
      curveRadius + 0.04,
      curveRadius + 0.04,
      SCREEN_HEIGHT + 0.3,
      64,
      1,
      true,
      Math.PI - curveAngle / 2 - 0.015,
      curveAngle + 0.03
    );
    const bezelMat = new THREE.MeshStandardMaterial({
      color: 0x020617,
      roughness: 0.7,
      metalness: 0.6,
      side: THREE.DoubleSide,
    });
    const bezelMesh = new THREE.Mesh(bezelGeo, bezelMat);
    bezelMesh.position.copy(screenMesh.position);
    scene.add(bezelMesh);

    // 8. Build 3D Seats Map
    const seatsMap = new Map();

    const cushionGeo = new THREE.BoxGeometry(SEAT_WIDTH, 0.12, SEAT_DEPTH);
    const backGeo = new THREE.BoxGeometry(SEAT_WIDTH, 0.48, 0.1);
    const headrestGeo = new THREE.BoxGeometry(SEAT_WIDTH * 0.78, 0.16, 0.12);
    const armGeo = new THREE.BoxGeometry(0.08, 0.26, SEAT_DEPTH * 0.9);
    const postGeo = new THREE.CylinderGeometry(0.04, 0.04, 0.3, 8);
    const trimGeo = new THREE.BoxGeometry(SEAT_WIDTH * 0.82, 0.03, 0.03);

    const armMat = new THREE.MeshStandardMaterial({
      color: 0x111827,
      roughness: 0.5,
      metalness: 0.3,
    });
    const pedestalMat = new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      metalness: 0.7,
      roughness: 0.4,
    });

    ROWS.forEach((row) => {
      const tier = getSeatTier(row);

      COLS.forEach((col) => {
        const seatCode = `${row}${col}`;
        const pos = getSeatPosition(row, col);

        const seatGroup = new THREE.Group();
        seatGroup.position.copy(pos);
        seatGroup.userData = { seatCode, row, col, tier };

        const seatVelvetMat = new THREE.MeshStandardMaterial({
          color: tier.baseHex,
          emissive: tier.emissiveHex,
          emissiveIntensity: tier.emissiveIntensity || 0.32,
          roughness: 0.55,
          metalness: 0.1,
        });

        // Cushion
        const cushion = new THREE.Mesh(cushionGeo, seatVelvetMat);
        cushion.position.set(0, 0.18, 0);
        cushion.userData = { isSeatPart: true, seatCode };
        seatGroup.add(cushion);

        // Backrest
        const backrest = new THREE.Mesh(backGeo, seatVelvetMat);
        backrest.position.set(0, 0.44, -SEAT_DEPTH / 2 + 0.05);
        backrest.rotation.x = -0.12;
        backrest.userData = { isSeatPart: true, seatCode };
        seatGroup.add(backrest);

        // Headrest
        const headrest = new THREE.Mesh(headrestGeo, seatVelvetMat);
        headrest.position.set(0, 0.7, -SEAT_DEPTH / 2 + 0.08);
        headrest.rotation.x = -0.12;
        headrest.userData = { isSeatPart: true, seatCode };
        seatGroup.add(headrest);

        // Armrests
        const leftArm = new THREE.Mesh(armGeo, armMat);
        leftArm.position.set(-SEAT_WIDTH / 2 - 0.04, 0.3, 0);
        seatGroup.add(leftArm);

        const rightArm = new THREE.Mesh(armGeo, armMat);
        rightArm.position.set(SEAT_WIDTH / 2 + 0.04, 0.3, 0);
        seatGroup.add(rightArm);

        // Pedestal
        const pedestal = new THREE.Mesh(postGeo, pedestalMat);
        pedestal.position.set(0, 0.06, 0);
        seatGroup.add(pedestal);

        // Trim
        const trimMat = new THREE.MeshBasicMaterial({ color: tier.trimHex });
        const trim = new THREE.Mesh(trimGeo, trimMat);
        trim.position.set(0, 0.78, -SEAT_DEPTH / 2 + 0.14);
        seatGroup.add(trim);

        // Crisp 3D Seat Code Badge on Chair Headrest (visible in overview mode)
        const numBadge = createSeatNumberSprite(seatCode, tier.color);
        numBadge.position.set(0, 0.7, -SEAT_DEPTH / 2 + 0.16);
        seatGroup.add(numBadge);

        scene.add(seatGroup);
        seatsMap.set(seatCode, seatGroup);
      });
    });

    engine.seatsMap = seatsMap;

    // 9. Animation & Render Loop + Zoom Distance Monitor
    const animate = () => {
      engine.animId = requestAnimationFrame(animate);

      // Camera Position Lerp
      if (engine.isTransitioning && engine.targetCamPos) {
        camera.position.lerp(engine.targetCamPos, 0.07);
        controls.target.lerp(engine.targetLookAt, 0.07);

        if (
          camera.position.distanceTo(engine.targetCamPos) < 0.04 &&
          controls.target.distanceTo(engine.targetLookAt) < 0.04
        ) {
          camera.position.copy(engine.targetCamPos);
          controls.target.copy(engine.targetLookAt);
          engine.isTransitioning = false;
        }
      }

      // Detect Max Zoom Out distance
      const dist = camera.position.distanceTo(controls.target);
      if (dist >= controls.maxDistance - 0.35) {
        if (!isMaxZoomRef.current) {
          isMaxZoomRef.current = true;
          setIsMaxZoom(true);
        }
      } else if (dist < controls.maxDistance - 0.6) {
        if (isMaxZoomRef.current) {
          isMaxZoomRef.current = false;
          setIsMaxZoom(false);
        }
      }

      // Auto-rotation when overview is active and enabled
      if (autoRotateRef.current && activePresetRef.current === 'OVERVIEW' && !engine.isTransitioning) {
        scene.rotation.y += 0.002;
      } else {
        scene.rotation.y = 0;
      }

      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    // 10. Resize Observer
    const handleResize = () => {
      if (!containerRef.current || !renderer || !camera) return;
      const w = containerRef.current.clientWidth;
      const h = containerRef.current.clientHeight || 560;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);

    // Cleanup on unmount
    return () => {
      window.removeEventListener('resize', handleResize);
      if (engine.animId) cancelAnimationFrame(engine.animId);
      controls.dispose();
      renderer.dispose();
      screenTex.dispose();
    };
  }, [getSeatPosition, movieTitle, createScreenCanvasTexture]);

  /* -------------------------------------------------------------------------
     Update Dynamic Seat Colors & Highlights
     ------------------------------------------------------------------------- */
  useEffect(() => {
    const { seatsMap } = engineRef.current;
    if (!seatsMap || seatsMap.size === 0) return;

    seatsMap.forEach((seatGroup, seatCode) => {
      const isBooked = bookedSeats.includes(seatCode);
      const isSelected = selectedSeats.includes(seatCode);
      const isHovered = hoveredSeat === seatCode;
      const row = seatCode.charAt(0);
      const tier = getSeatTier(row);

      let mainColor = tier.baseHex;
      let emissiveColor = tier.emissiveHex;
      let emissiveIntensity = tier.emissiveIntensity || 0.32;
      let roughness = 0.55;

      if (isBooked) {
        mainColor = 0x4c0519; // Deep Wine Velvet
        emissiveColor = 0x270719;
        emissiveIntensity = 0.2;
        roughness = 0.7;
      } else if (isSelected) {
        mainColor = 0x10b981; // Vivid Emerald
        emissiveColor = 0x34d399;
        emissiveIntensity = 0.85;
        roughness = 0.3;
      } else if (isHovered) {
        mainColor = 0x0284c7; // Vibrant Ocean Cyan
        emissiveColor = 0x38bdf8;
        emissiveIntensity = 0.75;
        roughness = 0.35;
      }

      seatGroup.children.forEach((child) => {
        if (child.userData?.isSeatPart && child.material) {
          child.material.color.setHex(mainColor);
          child.material.roughness = roughness;
          if (child.material.emissive) {
            child.material.emissive.setHex(emissiveColor);
            child.material.emissiveIntensity = emissiveIntensity;
          }
        }
      });
    });
  }, [bookedSeats, selectedSeats, hoveredSeat]);

  /* -------------------------------------------------------------------------
     Raycasting Seat Selection & Hover (Pointer Events)
     ------------------------------------------------------------------------- */
  const handlePointerDown = (e) => {
    engineRef.current.mouseDownPos = { x: e.clientX, y: e.clientY };
  };

  const handlePointerMove = (e) => {
    if (!containerRef.current || !engineRef.current.camera || !engineRef.current.scene) return;

    const rect = canvasRef.current.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

    engineRef.current.mouse.set(x, y);
    engineRef.current.raycaster.setFromCamera(engineRef.current.mouse, engineRef.current.camera);

    const intersects = engineRef.current.raycaster.intersectObjects(
      engineRef.current.scene.children,
      true
    );

    const seatHit = intersects.find((hit) => hit.object.userData?.seatCode);

    if (seatHit) {
      const code = seatHit.object.userData.seatCode;
      canvasRef.current.style.cursor = 'pointer';
      if (hoveredSeat !== code) {
        setHoveredSeat?.(code);
        updateHud(code);
      }
    } else {
      canvasRef.current.style.cursor = 'grab';
      if (hoveredSeat) setHoveredSeat?.(null);
    }
  };

  const handlePointerUp = (e) => {
    const dx = Math.abs(e.clientX - engineRef.current.mouseDownPos.x);
    const dy = Math.abs(e.clientY - engineRef.current.mouseDownPos.y);
    if (dx > 6 || dy > 6) return;

    if (!canvasRef.current || !engineRef.current.camera || !engineRef.current.scene) return;

    const rect = canvasRef.current.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

    engineRef.current.mouse.set(x, y);
    engineRef.current.raycaster.setFromCamera(engineRef.current.mouse, engineRef.current.camera);

    const intersects = engineRef.current.raycaster.intersectObjects(
      engineRef.current.scene.children,
      true
    );

    const seatHit = intersects.find((hit) => hit.object.userData?.seatCode);
    if (seatHit) {
      const seatCode = seatHit.object.userData.seatCode;
      if (!bookedSeats.includes(seatCode)) {
        if (!selectedSeats.includes(seatCode) && selectedSeats.length >= 10) {
          return;
        }
        onToggleSeat(seatCode);
        updateHud(seatCode);
      }
    }
  };

  const updateHud = (seatCode) => {
    const row = seatCode.charAt(0);
    const col = parseInt(seatCode.substring(1), 10);
    const tier = getSeatTier(row);
    const rowIdx = ROWS.indexOf(row);
    const distMeters = (5.5 + rowIdx * 1.5).toFixed(1);
    const angle = Math.max(26, Math.round(52 - rowIdx * 2.8 - Math.abs(col - 5.5) * 2.2));

    setHudInfo({
      seatCode,
      tierName: tier.name,
      tierColor: tier.color,
      distMeters,
      angle,
      price: Math.round((show?.price || 250) * tier.priceMultiplier),
    });
  };

  /* -------------------------------------------------------------------------
     Camera Preset Transition Controls
     ------------------------------------------------------------------------- */
  const transitionTo = (camPos, lookAtPos, presetName) => {
    setActivePreset(presetName);
    engineRef.current.targetCamPos = camPos;
    engineRef.current.targetLookAt = lookAtPos;
    engineRef.current.isTransitioning = true;
  };

  // 1. Overview
  const handleOverviewView = () => {
    transitionTo(new THREE.Vector3(0, 6.8, 14.2), new THREE.Vector3(0, 1.4, 2.5), 'OVERVIEW');
  };

  // 2. View from Selected Seat (First-Person POV)
  const handleSeatPov = (seatToView) => {
    const targetSeat = seatToView || selectedSeats[0] || 'D5';
    setCurrentPovSeat(targetSeat);
    const row = targetSeat.charAt(0);
    const col = parseInt(targetSeat.substring(1), 10);
    const pos = getSeatPosition(row, col);

    // Camera at eye height in this chair, looking directly at center screen
    const eyePos = new THREE.Vector3(pos.x, pos.y + 0.65, pos.z + 0.05);
    const screenCenter = new THREE.Vector3(0, 3.4, SCREEN_Z);

    transitionTo(eyePos, screenCenter, 'POV');
    updateHud(targetSeat);
  };

  // 3. Stage View (Looking back at auditorium)
  const handleStageView = () => {
    transitionTo(
      new THREE.Vector3(0, 1.8, SCREEN_Z + 1.2),
      new THREE.Vector3(0, 3.0, 7.5),
      'STAGE'
    );
  };

  // 4. Top-Down Bird's Eye View
  const handleTopView = () => {
    transitionTo(new THREE.Vector3(0, 15.0, 6.0), new THREE.Vector3(0, 0, 5.5), 'TOP');
  };

  // Smart Sweetspot Pick ("✦ Best 2 Seats")
  const handleBestSeatsPick = () => {
    if (selectedSeats.length >= 10) return;
    const sweetspotCodes = ['D5', 'D6', 'D4', 'D7', 'C5', 'C6', 'E5', 'E6'];
    const available = sweetspotCodes.filter(
      (code) => !bookedSeats.includes(code) && !selectedSeats.includes(code)
    );
    const remainingSlots = 10 - selectedSeats.length;
    const toPick = Math.min(remainingSlots, 2);

    if (toPick >= 2 && available.length >= 2) {
      onToggleSeat(available[0]);
      onToggleSeat(available[1]);
      handleSeatPov(available[0]);
    } else if (toPick >= 1 && available.length >= 1) {
      onToggleSeat(available[0]);
      handleSeatPov(available[0]);
    }
  };

  // Manual Zoom Step Controls (+ and -)
  const handleZoom = (step) => {
    const { camera, controls } = engineRef.current;
    if (!camera || !controls) return;
    const dir = new THREE.Vector3().subVectors(camera.position, controls.target);
    const currentDist = dir.length();
    const targetDist = THREE.MathUtils.clamp(
      currentDist + step,
      controls.minDistance,
      controls.maxDistance
    );
    dir.setLength(targetDist);
    camera.position.copy(controls.target).add(dir);
    controls.update();
  };

  return (
    <div className="relative w-full rounded-3xl overflow-hidden bg-slate-950 border border-slate-800 shadow-2xl select-none">
      {/* Three.js Canvas Container */}
      <div
        ref={containerRef}
        className="w-full h-[480px] sm:h-[540px] md:h-[600px] relative touch-none"
      >
        <canvas
          ref={canvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          className="w-full h-full block cursor-grab active:cursor-grabbing"
        />

        {/* Top Left: 3D Mode Live Badge & Sweetspot Recommendation */}
        <div className="absolute top-4 left-4 flex flex-wrap items-center gap-2 z-10 pointer-events-auto">
          <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-slate-900/85 border border-emerald-500/40 text-emerald-300 text-xs font-black backdrop-blur-md shadow-lg">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
            <Tv className="w-3.5 h-3.5 text-emerald-400" />
            <span>3D CINEMA AUDITORIUM</span>
          </div>

          <button
            onClick={handleBestSeatsPick}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white text-xs font-black shadow-lg shadow-emerald-600/30 transition-all cursor-pointer hover:scale-105 active:scale-95"
            title="Automatically pick the prime viewing sweetspot"
          >
            <Sparkles className="w-3.5 h-3.5 text-amber-300" />
            <span>✦ Pick Best Sweetspot Seats</span>
          </button>
        </div>

        {/* Top Right: Camera Presets Switcher Bar */}
        <div className="absolute top-4 right-4 flex items-center gap-1.5 bg-slate-900/90 p-1.5 rounded-2xl border border-slate-700/80 backdrop-blur-md shadow-xl z-10">
          <button
            onClick={handleOverviewView}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
              activePreset === 'OVERVIEW'
                ? 'bg-emerald-600 text-white shadow-md'
                : 'text-slate-300 hover:text-white hover:bg-slate-800'
            }`}
            title="Overview of whole auditorium"
          >
            <Camera className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Overview</span>
          </button>

          <button
            onClick={() => handleSeatPov()}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
              activePreset === 'POV'
                ? 'bg-emerald-600 text-white shadow-md ring-2 ring-emerald-400/50'
                : 'text-slate-300 hover:text-white hover:bg-slate-800'
            }`}
            title="First-person screen view from your selected seat"
          >
            <Eye className="w-3.5 h-3.5 text-emerald-400" />
            <span>View From Seat</span>
          </button>

          <button
            onClick={handleStageView}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
              activePreset === 'STAGE'
                ? 'bg-amber-600 text-white shadow-md'
                : 'text-slate-300 hover:text-white hover:bg-slate-800'
            }`}
            title="Look up from the stage back at seats"
          >
            <Layers className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">From Stage</span>
          </button>

          <button
            onClick={handleTopView}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
              activePreset === 'TOP'
                ? 'bg-cyan-600 text-white shadow-md'
                : 'text-slate-300 hover:text-white hover:bg-slate-800'
            }`}
            title="Top-down bird's-eye view"
          >
            <Maximize2 className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Top Down</span>
          </button>

          <button
            onClick={() => setAutoRotate(!autoRotate)}
            className={`p-1.5 rounded-xl transition-all cursor-pointer ${
              autoRotate ? 'bg-emerald-500/30 text-emerald-300' : 'text-slate-400 hover:text-white'
            }`}
            title="Toggle cinematic slow rotation"
          >
            <RotateCw className={`w-3.5 h-3.5 ${autoRotate ? 'animate-spin' : ''}`} />
          </button>
        </div>

        {/* Max Zoom Notification Banner */}
        {isMaxZoom && (
          <div className="absolute top-18 left-1/2 -translate-x-1/2 bg-slate-900/95 border border-emerald-500/70 text-emerald-300 px-4 py-2 rounded-2xl shadow-2xl backdrop-blur-md flex items-center gap-2.5 text-xs font-bold animate-pulse z-20">
            <Maximize2 className="w-4 h-4 text-emerald-400" />
            <span>Maximum Zoom-Out Limit • Full Cinema Hall in View</span>
            <button
              onClick={handleOverviewView}
              className="ml-2 text-[10px] bg-emerald-600 hover:bg-emerald-500 text-white font-black px-2.5 py-1 rounded-xl transition-all cursor-pointer flex items-center gap-1"
            >
              <RefreshCw className="w-3 h-3" /> Reset View
            </button>
          </div>
        )}

        {/* Bottom Left: Interactive Seat HUD Card (when hovering or in POV) */}
        {hudInfo && (
          <div className="absolute bottom-16 sm:bottom-4 left-4 bg-slate-900/95 border border-slate-700/90 rounded-2xl p-3.5 text-white backdrop-blur-md shadow-2xl max-w-[280px] z-10 animate-fade-in">
            <div className="flex items-center justify-between pb-2 border-b border-slate-800">
              <span className="text-base font-black font-mono text-emerald-400">
                Seat {hudInfo.seatCode}
              </span>
              <span
                className="text-[10px] font-extrabold px-2 py-0.5 rounded-full border border-slate-700 bg-slate-800"
                style={{ color: hudInfo.tierColor }}
              >
                {hudInfo.tierName}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-2 text-[11px]">
              <div>
                <span className="text-slate-400 block text-[9px] uppercase font-bold">
                  Distance to Screen
                </span>
                <span className="font-bold text-slate-200">{hudInfo.distMeters} meters</span>
              </div>
              <div>
                <span className="text-slate-400 block text-[9px] uppercase font-bold">
                  Screen Viewing Angle
                </span>
                <span className="font-bold text-slate-200">{hudInfo.angle}° Optic FOV</span>
              </div>
            </div>

            <div className="mt-2.5 pt-2 border-t border-slate-800 flex items-center justify-between text-xs">
              <span className="font-extrabold text-white">₹{hudInfo.price}</span>
              <button
                onClick={() => handleSeatPov(hudInfo.seatCode)}
                className="text-[10px] text-emerald-300 font-bold hover:underline flex items-center gap-1 cursor-pointer"
              >
                <Eye className="w-3 h-3" /> Look from here
              </button>
            </div>
          </div>
        )}

        {/* Bottom Right: First-Person POV Active Indicator */}
        {activePreset === 'POV' && (
          <div className="absolute bottom-4 right-4 bg-emerald-950/95 border border-emerald-500/60 rounded-2xl px-4 py-2.5 text-white backdrop-blur-md shadow-2xl z-10 flex items-center gap-3">
            <div className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-ping" />
            <div>
              <span className="block text-xs font-black text-emerald-300">
                Facing Screen from Seat {currentPovSeat || selectedSeats[0] || 'D5'}
              </span>
              <span className="block text-[10px] text-slate-300">
                Direct Sightline to CineLedger Main Stage Screen
              </span>
            </div>
            <button
              onClick={handleOverviewView}
              className="text-[10px] font-black bg-emerald-500 hover:bg-emerald-400 text-slate-950 px-2.5 py-1 rounded-xl transition-all cursor-pointer ml-2"
            >
              Exit POV
            </button>
          </div>
        )}

        {/* Interactive Zoom Controls (+ and -) at Bottom Right */}
        <div className="absolute bottom-16 right-4 sm:bottom-4 sm:right-4 flex flex-col gap-1.5 bg-slate-900/90 p-1.5 rounded-2xl border border-slate-700/80 backdrop-blur-md shadow-xl z-10">
          <button
            onClick={() => handleZoom(-1.5)}
            className="p-2 rounded-xl text-slate-300 hover:text-white hover:bg-slate-800 transition-all cursor-pointer active:scale-90"
            title="Zoom In"
          >
            <ZoomIn className="w-4 h-4 text-emerald-400" />
          </button>
          <button
            onClick={() => handleZoom(1.5)}
            className="p-2 rounded-xl text-slate-300 hover:text-white hover:bg-slate-800 transition-all cursor-pointer active:scale-90"
            title="Zoom Out"
          >
            <ZoomOut className="w-4 h-4 text-slate-400" />
          </button>
        </div>

        {/* Bottom Navigation Hint Bar */}
        <div className="absolute bottom-2 left-1/2 -translate-x-1/2 hidden md:flex items-center gap-4 text-[10px] font-semibold text-slate-400 bg-slate-900/80 px-4 py-1.5 rounded-full border border-slate-800 backdrop-blur-xs z-10 pointer-events-none">
          <span>🖱️ Click seat to select</span>
          <span>•</span>
          <span>🔄 Drag to rotate view</span>
          <span>•</span>
          <span>🔍 Scroll / +/- buttons to zoom</span>
        </div>
      </div>

      {/* 3D Seat Status Legend & Categories Strip */}
      <div className="bg-slate-900/95 px-4 py-3 border-t border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex items-center gap-1.5 text-amber-300 font-bold">
            <span className="w-3 h-3 rounded-md bg-amber-500 border border-amber-300 shadow-xs" />
            <span>VIP Recliner (Row A-B)</span>
          </div>

          <div className="flex items-center gap-1.5 text-emerald-300 font-bold">
            <span className="w-3 h-3 rounded-md bg-emerald-600 border border-emerald-400 shadow-xs" />
            <span>Prime IMAX Sweetspot (Row C-E)</span>
          </div>

          <div className="flex items-center gap-1.5 text-sky-300 font-bold">
            <span className="w-3 h-3 rounded-md bg-blue-600 border border-sky-400 shadow-xs" />
            <span>Standard Executive (Row F-H)</span>
          </div>

          <div className="flex items-center gap-1.5 text-rose-300 font-bold">
            <span className="w-3 h-3 rounded-md bg-purple-900 border border-rose-800/80" />
            <span className="text-rose-300">Booked / Sold</span>
          </div>

          <div className="flex items-center gap-1.5 text-emerald-400 font-black">
            <span className="w-3 h-3 rounded-md bg-emerald-400 border border-white shadow-sm shadow-emerald-400/80" />
            <span>Selected</span>
          </div>
        </div>

        {selectedSeats.length > 0 && (
          <div className="text-emerald-400 font-black text-xs flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-amber-300" />
            <span>
              {selectedSeats.length}/10 Seat(s) Selected
              {selectedSeats.length >= 10 ? ' (Max Limit)' : ''}
            </span>
          </div>
        )}
      </div>
    </div>
  );
};