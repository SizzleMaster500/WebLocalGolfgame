// holeView.js: builds everything you see on one hole (ground, grass, trees, water, flag, props and
// the distant hills) under one group, and can throw it all away again when the next hole loads.
import * as THREE from 'three';
import { buildHorizon } from './scene.js';
import { buildTerrain } from './terrainMesh.js';
import { GrassField } from './grass.js';
import { buildVegetation } from './vegetation.js';
import { buildCourseProps } from './courseProps.js';
import { CUP_R } from '../physics.js';
import { alpineLand, buildAlpineScenery } from './alpineProps.js';
import { buildCoastalScenery } from './coastalProps.js';

export function buildHoleView(scene, world, quality, qualityName) {
  const root = new THREE.Group(); root.name = `hole-${world.n}`;
  scene.add(root);
  const b = world.bounds;
  const alpine = world.theme === 'alpine', coastal = world.theme === 'coastal';
  if (!alpine && !(coastal && world.coast)) buildHorizon(root, { x: (b.minX + b.maxX) / 2, z: (b.minZ + b.maxZ) / 2 }, 7 + world.n);
  const terrain = buildTerrain(world, { step: qualityName === 'low' ? 1.6 : 1.15, splatRes: 0.6, stripeWidth: 6, matColor: [0.42, 0.40, 0.35], greenPattern: world.def.greenPattern || 'checker',
    ...(alpine ? { dry: 1, outer: 2300, outerStep: 26, outerLift: alpineLand(world).off } : {}) });
  root.add(terrain);
  world.meshHeight = terrain.userData.meshHeight;
  terrain.userData.setCup(world.cupX, world.cupZ, CUP_R * 0.985); // a real hole in the green
  buildVegetation(root, world.scenery, world);
  const props = buildCourseProps(root, world);
  const grass = new GrassField(root, world, quality);
  const scenery = alpine ? buildAlpineScenery(root, world) : coastal ? buildCoastalScenery(root, world) : null;
  return {
    root, props, grass, terrain, scenery,
    update(dt, time, wind, camera) { props.update(dt, time, wind, camera); grass.update(camera, time); if (scenery) scenery.update(dt, time, camera); },
    dispose() {
      grass.dispose();
      scene.remove(root);
      if (terrain.userData.dispose) terrain.userData.dispose();
      root.traverse(o => {
        if (o.geometry) o.geometry.dispose();
        const ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
        for (const m of ms) { if (m.map && !m.map.userData.keep) m.map.dispose(); m.dispose(); }
      });
    },
  };
}
