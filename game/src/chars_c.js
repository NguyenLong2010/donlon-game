// chars_c.js — Claude (part C), FPS pass 26/11/2026 (user: "đo fps rồi fix đi" + "còn lại bạn làm nốt").
// The block characters of characters.js (G.Character: Dôn, Lôn, Nhôn, Chôn, villagers, party allies) are built from ~24 separate
// meshes each, one draw call per mesh: the Part 1 village spent ~360 draw calls on 15 characters. On the first update() of each
// character, the static meshes directly under every animated joint group (legs, arms, hands, upper body) are merged per material
// into one mesh in that joint's space. Animation only rotates the joint groups, so nothing moves differently.
// Left alone on purpose: the head group (lonarmor.js hides the head parts that come after the face by child index), the face,
// the name tag, transparent materials, armour (this.armor), weapon (this.sword) and shield (this.shield) subtrees, and anything
// added after the first update. characters.js is not edited. ?nocharmerge turns it off.
'use strict';
(function () {
  if (new URLSearchParams(location.search).has('nocharmerge') || !G.Character) return;
  const P = G.Character.prototype, up0 = P.update;
  function mergeGroup(group) {
    const byMat = new Map();
    for (const o of group.children) {
      if (!o.isMesh || o.isSkinnedMesh || o.isInstancedMesh || Array.isArray(o.material) || o.material.transparent || o.children.length) continue;
      const g = o.geometry; if (!g.attributes.position || !g.attributes.normal || (g.morphAttributes && Object.keys(g.morphAttributes).length)) continue;
      const key = o.material.uuid + '|' + Object.keys(g.attributes).sort().join(',');
      if (!byMat.has(key)) byMat.set(key, []); byMat.get(key).push(o);
    }
    let saved = 0;
    for (const list of byMat.values()) {
      if (list.length < 2) continue;
      const names = Object.keys(list[0].geometry.attributes).filter(n => n === 'position' || n === 'normal' || n === 'uv');
      if (!list.every(o => names.every(n => o.geometry.attributes[n]))) continue;
      let nv = 0, ni = 0; for (const o of list) { const g = o.geometry; nv += g.attributes.position.count; ni += g.index ? g.index.count : g.attributes.position.count; }
      const arr = {}; for (const n of names) arr[n] = new Float32Array(nv * (n === 'uv' ? 2 : 3));
      const idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni), v = new THREE.Vector3(), nm = new THREE.Matrix3();
      let vo = 0, io = 0;
      for (const o of list) {
        o.updateMatrix(); const M = o.matrix, g = o.geometry, cnt = g.attributes.position.count; nm.getNormalMatrix(M);
        for (let i = 0; i < cnt; i++) {
          v.fromBufferAttribute(g.attributes.position, i).applyMatrix4(M); arr.position.set([v.x, v.y, v.z], (vo + i) * 3);
          v.fromBufferAttribute(g.attributes.normal, i).applyMatrix3(nm).normalize(); arr.normal.set([v.x, v.y, v.z], (vo + i) * 3);
          if (arr.uv) arr.uv.set([g.attributes.uv.getX(i), g.attributes.uv.getY(i)], (vo + i) * 2);
        }
        const flip = M.determinant() < 0;
        if (g.index) for (let i = 0; i < g.index.count; i += 3) { idx[io++] = vo + g.index.getX(i); idx[io++] = vo + g.index.getX(i + (flip ? 2 : 1)); idx[io++] = vo + g.index.getX(i + (flip ? 1 : 2)); }
        else for (let i = 0; i < cnt; i += 3) { idx[io++] = vo + i; idx[io++] = vo + i + (flip ? 2 : 1); idx[io++] = vo + i + (flip ? 1 : 2); }
        vo += cnt;
      }
      const geo = new THREE.BufferGeometry();
      for (const n of names) geo.setAttribute(n, new THREE.BufferAttribute(arr[n], n === 'uv' ? 2 : 3));
      geo.setIndex(new THREE.BufferAttribute(idx, 1)); geo.computeBoundingSphere();
      const merged = new THREE.Mesh(geo, list[0].material); merged.name = 'charMergeC'; merged.castShadow = false; merged.frustumCulled = list[0].frustumCulled;
      merged.userData.charMergeC = list.length;
      const at = group.children.indexOf(list[0]);
      for (const o of list) group.remove(o);
      group.children.splice(Math.min(at, group.children.length), 0, merged); merged.parent = group;   // keep the original position in the child order
      saved += list.length - 1;
    }
    return saved;
  }
  P.update = function (dt, speed) {
    if (!this._mergeC) {
      this._mergeC = true;
      try {
        const skip = new Set(); const mark = o => o && o.traverse(n => skip.add(n));
        mark(this.head); mark(this.sword); mark(this.shield); mark(this.nameTag); (this.armor || []).forEach(mark);
        const groups = []; this.model.traverse(n => { if (!n.isMesh && n.children.length && !skip.has(n)) groups.push(n); });
        let saved = 0; for (const g of groups) saved += mergeGroup(g);
        this._mergeSaved = saved;
      } catch (e) { console.warn('[C] character merge skipped', this.key, e); }
    }
    return up0.call(this, dt, speed);
  };
})();
