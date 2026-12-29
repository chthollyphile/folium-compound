// 桌面宠物 · 3D 模型公共工具（Three.js 材质、顶点色绘制、网格挂载与弹簧插值）
// 对外暴露 window.Pet3DModelCommon.createModelKit(THREE, palette, options)
(function attachModelCommon(root) {
  'use strict';

  function clamp01(value) {
    return Math.min(1, Math.max(0, value));
  }

  function smoothstep(edge0, edge1, value) {
    const span = edge1 - edge0 || 1;
    const t = clamp01((value - edge0) / span);
    return t * t * (3 - 2 * t);
  }

  function springStep(value, velocity, target, stiffness, damping, dt) {
    const acc = (target - value) * stiffness - velocity * damping;
    const nextV = velocity + acc * dt;
    return [value + nextV * dt, nextV];
  }

  function createModelKit(THREE, PAL, options = {}) {
    if (!THREE) throw new Error('Three.js 未加载');
    const defaultRoughness = Number.isFinite(Number(options.roughness)) ? Number(options.roughness) : 0.62;

    function standard(materialOptions = {}) {
      return new THREE.MeshStandardMaterial({
        color: materialOptions.color ?? 0xffffff,
        vertexColors: materialOptions.vertexColors === true,
        roughness: materialOptions.roughness ?? defaultRoughness,
        metalness: 0,
        transparent: materialOptions.transparent === true,
        opacity: materialOptions.opacity ?? 1,
        depthWrite: materialOptions.depthWrite !== false,
        emissive: materialOptions.emissive ?? 0x000000,
        emissiveIntensity: materialOptions.emissiveIntensity ?? 0,
        toneMapped: materialOptions.toneMapped !== false,
      });
    }

    function paintGeometry(geometry, colorFn) {
      const pos = geometry.attributes.position;
      const colors = new Float32Array(pos.count * 3);
      const out = new THREE.Color();
      for (let i = 0; i < pos.count; i += 1) {
        colorFn(pos.getX(i), pos.getY(i), pos.getZ(i), out, i);
        colors[i * 3] = out.r;
        colors[i * 3 + 1] = out.g;
        colors[i * 3 + 2] = out.b;
      }
      geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
      return geometry;
    }

    function paintSolid(geometry, colorKey) {
      return paintGeometry(geometry, (x, y, z, out) => out.copy(PAL[colorKey]));
    }

    function addMesh(parent, geometry, material, meshOptions = {}) {
      const mesh = new THREE.Mesh(geometry, material);
      const { position = [0, 0, 0], rotation = [0, 0, 0], scale = [1, 1, 1], name = '' } = meshOptions;
      mesh.position.set(position[0], position[1], position[2]);
      mesh.rotation.set(rotation[0], rotation[1], rotation[2]);
      mesh.scale.set(scale[0], scale[1], scale[2]);
      mesh.name = name;
      parent.add(mesh);
      return mesh;
    }

    return {
      clamp01,
      smoothstep,
      springStep,
      standard,
      paintGeometry,
      paintSolid,
      addMesh,
    };
  }

  const api = { clamp01, smoothstep, springStep, createModelKit };
  root.Pet3DModelCommon = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);