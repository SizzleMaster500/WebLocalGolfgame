// ctpMarkers.js: closest to the pin on the green. A small white sign on a stake with a player's name in
// their colour (and the distance), and small coloured balls where the challenge's balls stopped.
// Everything is one group; set() rebuilds only what changed, dispose() removes it all.
import * as THREE from 'three';

const SIGN_W = 0.62, SIGN_H = 0.34, POST = 0.95;

// the sign's face: white, a thin dark border, the name in the player's colour, the distance under it
function signTexture(name, color, line2) {
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 140;
  const g = cv.getContext('2d');
  g.fillStyle = '#fbfbf7'; g.fillRect(0, 0, 256, 140);
  g.strokeStyle = '#2a2f2a'; g.lineWidth = 6; g.strokeRect(3, 3, 250, 134);
  g.fillStyle = '#5a5f5a'; g.font = 'bold 18px system-ui, sans-serif'; g.textAlign = 'center';
  g.fillText('CLOSEST TO THE PIN', 128, 30);
  let size = 44; g.font = `900 ${size}px system-ui, sans-serif`;
  while (g.measureText(name).width > 230 && size > 18) { size -= 2; g.font = `900 ${size}px system-ui, sans-serif`; }
  g.fillStyle = color; g.fillText(name, 128, 80);
  if (line2) { g.fillStyle = '#2a2f2a'; g.font = 'bold 26px system-ui, sans-serif'; g.fillText(line2, 128, 120); }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

export function createCtpMarkers(scene, ground) {
  const group = new THREE.Group(); group.name = 'ctpMarkers'; scene.add(group);
  const postGeo = new THREE.BoxGeometry(0.035, POST, 0.035), postMat = new THREE.MeshStandardMaterial({ color: 0xe9e9e2, roughness: 0.7 });
  const boardGeo = new THREE.PlaneGeometry(SIGN_W, SIGN_H), ballGeo = new THREE.SphereGeometry(0.06, 10, 8);
  const ballMats = new Map(); // one material a colour
  let sign = null, signKey = '', balls = [], ballKey = '';
  const ballMat = c => { if (!ballMats.has(c)) ballMats.set(c, new THREE.MeshStandardMaterial({ color: c, roughness: 0.35, emissive: c, emissiveIntensity: 0.25 })); return ballMats.get(c); };
  function clearSign() {
    if (!sign) return;
    group.remove(sign.g); sign.mat.map.dispose(); sign.mat.dispose(); sign = null; signKey = '';
  }
  return {
    // the sign: { x, z, name, color, text, faceX, faceZ } (faces the point faceX/faceZ, usually the tee) or null
    setSign(s) {
      const key = s ? `${s.x.toFixed(2)}|${s.z.toFixed(2)}|${s.name}|${s.color}|${s.text}` : '';
      if (key === signKey) return;
      clearSign(); if (!s) return;
      signKey = key;
      const mat = new THREE.MeshStandardMaterial({ map: signTexture(s.name, s.color, s.text), roughness: 0.8, side: THREE.DoubleSide });
      const g = new THREE.Group();
      // beside the ball (0.35 m to its side, away from the hole), so the ball itself stays in view
      const yaw = Math.atan2((s.faceX ?? s.x) - s.x, (s.faceZ ?? s.z + 1) - s.z);
      const ox = Math.cos(yaw) * 0.35, oz = -Math.sin(yaw) * 0.35, x = s.x + ox, z = s.z + oz, y = ground(x, z);
      const post = new THREE.Mesh(postGeo, postMat); post.position.set(0, POST / 2, 0); post.castShadow = true; g.add(post);
      const board = new THREE.Mesh(boardGeo, mat); board.position.set(0, POST - 0.02 + SIGN_H / 2 - 0.1, 0.025); board.castShadow = true; g.add(board);
      g.position.set(x, y - 0.05, z); g.rotation.y = yaw;
      group.add(g); sign = { g, mat };
    },
    // the challenge's balls: [{ x, z, color }]
    setBalls(list) {
      const key = list.map(b => `${b.x.toFixed(2)},${b.z.toFixed(2)},${b.color}`).join(';');
      if (key === ballKey) return;
      ballKey = key;
      for (const m of balls) group.remove(m);
      balls = list.map(b => { const m = new THREE.Mesh(ballGeo, ballMat(b.color)); m.position.set(b.x, ground(b.x, b.z) + 0.045, b.z); m.castShadow = true; group.add(m); return m; });
    },
    dispose() {
      clearSign(); for (const m of balls) group.remove(m); balls = [];
      scene.remove(group); postGeo.dispose(); postMat.dispose(); boardGeo.dispose(); ballGeo.dispose();
      for (const m of ballMats.values()) m.dispose(); ballMats.clear();
    },
  };
}
