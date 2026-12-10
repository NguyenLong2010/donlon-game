// npcs_c.js — Claude (part C), 26/11/2026. User: "nhân vật người vẫn lỗi" (Bé Tí showed as a bare grey mannequin).
// The three NPC models the user chose on 23/11 (memory: character-model-decisions) were never put in the web build:
//   Bé Tí = "girl" by susl, Hạnh = "Taila | Original work" by Partaevil, Phúc = "Anime Character Model - Boy" by VR Avatars
//   (all CC BY 4.0, credited in credits_c.js). Files: maps/bosses/NPC_*.glb (the original Sketchfab downloads).
// They have no usable walk/idle clips, so they are G.BossRig rigs (bosses_c.js): Quaternius UAL clips retargeted onto their
// own skeletons (VRM J_Bip_*, Rigify DEF-* — glb.js drops the dots: DEF-upper_armL —, Mixamo). Swap point: game.npcs.add(id, char, ...) for ids 'ti', 'hanh', 'phuc'
// (story.js creates them with G.createVillager / new G.Character): the block rig is disposed and the BossRig takes its place
// once the GLB is loaded. setAnim('talk') plays a talking idle. No other file is edited. ?oldnpc turns it off.
'use strict';
(function () {
  if (new URLSearchParams(location.search).has('oldnpc')) return;
  const B = G.BossC; if (!B || !B.register) return;
  const NOCACHE = new URLSearchParams(location.search).has('nomodelcache');   // [B]
  const MAP_VRM = [[/^J_Bip_C_Hips_\d+$/, 'pelvis'], [/^J_Bip_C_Spine_\d+$/, 'spine_01'], [/^J_Bip_C_Chest_\d+$/, 'spine_02'], [/^J_Bip_C_UpperChest_\d+$/, 'spine_03'],
    [/^J_Bip_C_Neck_\d+$/, 'neck_01'], [/^J_Bip_C_Head_\d+$/, 'Head'],
    [/^J_Bip_L_Shoulder_\d+$/, 'clavicle_l'], [/^J_Bip_L_UpperArm_\d+$/, 'upperarm_l'], [/^J_Bip_L_LowerArm_\d+$/, 'lowerarm_l'], [/^J_Bip_L_Hand_\d+$/, 'hand_l'],
    [/^J_Bip_R_Shoulder_\d+$/, 'clavicle_r'], [/^J_Bip_R_UpperArm_\d+$/, 'upperarm_r'], [/^J_Bip_R_LowerArm_\d+$/, 'lowerarm_r'], [/^J_Bip_R_Hand_\d+$/, 'hand_r'],
    [/^J_Bip_L_UpperLeg_\d+$/, 'thigh_l'], [/^J_Bip_L_LowerLeg_\d+$/, 'calf_l'], [/^J_Bip_L_Foot_\d+$/, 'foot_l'],
    [/^J_Bip_R_UpperLeg_\d+$/, 'thigh_r'], [/^J_Bip_R_LowerLeg_\d+$/, 'calf_r'], [/^J_Bip_R_Foot_\d+$/, 'foot_r']];
  const MAP_RIGIFY = [[/^DEF-spine_\d+$/, 'pelvis'], [/^DEF-spine001_\d+$/, 'spine_01'], [/^DEF-spine002_\d+$/, 'spine_02'], [/^DEF-spine003_\d+$/, 'spine_03'],
    [/^DEF-spine004_\d+$/, 'neck_01'], [/^DEF-spine006_\d+$/, 'Head'],
    [/^DEF-shoulderL_\d+$/, 'clavicle_l'], [/^DEF-upper_armL_\d+$/, 'upperarm_l'], [/^DEF-forearmL_\d+$/, 'lowerarm_l'], [/^DEF-handL_\d+$/, 'hand_l'],
    [/^DEF-shoulderR_\d+$/, 'clavicle_r'], [/^DEF-upper_armR_\d+$/, 'upperarm_r'], [/^DEF-forearmR_\d+$/, 'lowerarm_r'], [/^DEF-handR_\d+$/, 'hand_r'],
    [/^DEF-thighL_\d+$/, 'thigh_l'], [/^DEF-shinL_\d+$/, 'calf_l'], [/^DEF-footL_\d+$/, 'foot_l'],
    [/^DEF-thighR_\d+$/, 'thigh_r'], [/^DEF-shinR_\d+$/, 'calf_r'], [/^DEF-footR_\d+$/, 'foot_r']];
  // [C] 26/11 Leon (Washington's representative 'usrep', US generals / officer via G.createUSRep). Node names keep spaces or get '_'.
  const L = (a, b) => [new RegExp('^' + a.replace(/ /g, '[ _]') + '_[0-9]+$'), b];
  const MAP_LEON = [L('root hips', 'pelvis'), L('spine lower', 'spine_01'), L('spine upper', 'spine_03'), L('head neck lower', 'neck_01'), L('head', 'Head'),
    L('arm left shoulder', 'clavicle_l'), L('arm left upperarm', 'upperarm_l'), L('arm left forearm', 'lowerarm_l'), L('arm left wrist', 'hand_l'),
    L('arm right shoulder', 'clavicle_r'), L('arm right upperarm', 'upperarm_r'), L('arm right forearm', 'lowerarm_r'), L('arm right wrist', 'hand_r'),
    L('leg left thigh', 'thigh_l'), L('leg left knee', 'calf_l'), L('leg left ankle', 'foot_l'), L('leg right thigh', 'thigh_r'), L('leg right knee', 'calf_r'), L('leg right ankle', 'foot_r')];
  const NPC = {
    usrep: { key: 'NPC_Leon', name: 'Đại diện Mỹ', height: 1.82, cfg: { file: 'Leon.glb', map: MAP_LEON, head: MAP_LEON[4][0], feet: [MAP_LEON[15][0], MAP_LEON[18][0]], footH: 0.08, clamp: [], act: {} } },
    ti: { key: 'NPC_BeTi', name: 'Bé Tí', height: 1.3, cfg: { file: 'NPC_Ti_Girl.glb', map: MAP_VRM, head: /^J_Bip_C_Head_\d+$/, feet: [/^J_Bip_L_Foot_\d+$/, /^J_Bip_R_Foot_\d+$/], footH: 0.06, clamp: [], act: {} } },
    hanh: { key: 'NPC_Hanh', name: 'Hạnh', height: 1.65, cfg: { file: 'NPC_Hanh_Taila.glb', map: MAP_RIGIFY, head: /^DEF-spine006_\d+$/, feet: [/^DEF-footL_\d+$/, /^DEF-footR_\d+$/], footH: 0.07, clamp: [], act: {} } },
    phuc: { key: 'NPC_Phuc', name: 'Phúc', height: 1.75, cfg: { file: 'NPC_Phuc_AnimeBoy.glb', map: B.MAP_MIXAMO, head: /mixamorigHead_\d+$/, feet: [/mixamorigLeftFoot_\d+$/, /mixamorigRightFoot_\d+$/], footH: 0.08, clamp: [], act: {} } }
  };
  if (!new URLSearchParams(location.search).has('leon')) delete NPC.usrep;   // [C] Leon's rig still deforms (0.01 root-bone scale, helper bones): test only with ?leon
  const loads = []; for (const id in NPC) loads.push(B.register(NPC[id].key, NPC[id].cfg));
  const ready = id => B.ready(NPC[id].key);
  function makeRig(id, old) {
    const d = NPC[id];
    const r = new G.BossRig(d.key, d.cfg, { name: (old && old.name) || d.name, height: d.height, tagColor: '#ffffff' });
    r.key = id; r._npcC = true;
    if (id === 'usrep' && G.bossesH1 && G.bossesH1.fit) G.bossesH1.fit(r, d.height, d.cfg.footH);   // [C] Leon's root bone carries a 0.01 scale: fit by the visible mesh
    // NPC contract (entities.js NPC / story.js): setAnim('talk' | 'idle' | ...) — talking idle while in a dialogue
    r.setAnim = s => { r.state = s || 'idle'; r.act.idle = s === 'talk' ? 'Idle_Talking_Loop' : s === 'celebrate' || s === 'cheer' ? 'Idle_FoldArms_Loop' : 'Idle_Loop'; };
    return r;
  }
  const hook = () => {
    const g = G.game; if (!g || !g.npcs || !g.npcs.add || g.npcs._npcC) return false;
    const add0 = g.npcs.add.bind(g.npcs); g.npcs._npcC = true;
    g.npcs.add = function (id, char, pos, opts) {
      if (NPC[id] && ready(id) && char && !char._npcC) {
        try { const r = makeRig(id, char); if (char.dispose) char.dispose(); char = r; } catch (e) { console.warn('[C] npc model failed, block model kept:', id, e); }
      }
      return add0(id, char, pos, opts);
    };
    return true;
  };
  if (!hook()) { const iv = setInterval(() => { if (hook()) clearInterval(iv); }, 200); }
  // NPCs added before the GLBs finished loading keep their block rig until here: swap them in place
  Promise.all(loads).then(() => {
    const swap = () => {
      const g = G.game; if (!g || !g.npcs || !g.npcs.byId) return false;
      for (const id in NPC) {
        const n = g.npcs.byId[id]; if (!n || !n.char || n.char._npcC || !ready(id)) continue;
        try {
          const old = n.char, r = makeRig(id, old), p = old.root.position.clone();
          if (old.root.parent) old.root.parent.add(r.root); r.root.position.copy(p); r.face(old.yaw || 0, true);
          n.char = r; if (old.dispose) old.dispose();
          if (!NOCACHE) return false;   // [B] one NPC per pass (Bé Tí, Hạnh, Phúc were built in the same frame); the interval below does the next
        } catch (e) { console.warn('[C] npc swap failed', id, e); }
      }
      return true;
    };
    if (!swap()) { const iv = setInterval(() => { if (swap()) clearInterval(iv); }, NOCACHE ? 500 : 150); }
  });
  G.NpcC = { NPC, ready, makeRig };
  // [C] G.createUSRep (P2 survey team, P3 generals, P4 officer) -> Leon too, once loaded
  const rep0 = G.createUSRep;
  if (rep0) G.createUSRep = o => { if (NPC.usrep && ready('usrep')) { try { return makeRig('usrep', { name: (o && o.name) || NPC.usrep.name }); } catch (e) { console.warn('[C] Leon rig failed', e); } } return rep0(o); };
})();
