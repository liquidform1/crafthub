// CraftHub: vanilla mob animations on top of the renderer's own walk cycle.
// minecraft-renderer only swings mob legs (`_legRig`). This adds what vanilla Java Edition's models do in setupAnim:
//  - HumanoidModel: arms swing opposite to the legs while walking, and sway a little while idle (AnimationUtils.bobArms)
//  - AbstractZombieModel (zombie, husk, drowned, zombie villager, zombified piglin): arms held out in front,
//    raised higher when the mob is after a player (AnimationUtils.animateZombieArms)
//  - SkeletonModel (skeleton, stray, bogged): the bow is raised and drawn at a player in range (ArmPose.BOW_AND_ARROW)
//  - EndermanModel: half the arm swing; IronGolemModel: the big triangle wave arm swing
//  - SpiderModel: all eight legs scuttle (the renderer had none for spiders); ChickenModel: wings flap in the air
// The formulas are vanilla's (limbSwing / limbSwingAmount / ageInTicks, the same numbers the renderer's legs use).
//
// Rotations happen around each part's real pivot. The renderer nests the skinned (bedrock geometry) models' bones with
// their absolute pivots as local positions, so a plain bone.rotation swings an arm around a point far above the head.
// Like the renderer's own leg rig, a bone is posed as parentInverse * T(pivot) * R * T(-pivot) * parent * rest
// (all in model space).

type Vec = { x: number, y: number, z: number }
type Rot = [x: number, y: number, z: number]

const ZOMBIES = new Set(['zombie', 'husk', 'drowned', 'zombie_villager', 'zombified_piglin'])
const SKELETONS = new Set(['skeleton', 'stray', 'bogged'])
const HUMANOIDS = new Set([...ZOMBIES, ...SKELETONS, 'wither_skeleton', 'piglin', 'piglin_brute', 'enderman', 'player', 'giant'])
const HOSTILE_AIM = new Set([...ZOMBIES, ...SKELETONS, 'piglin_brute'])
const PI = Math.PI

/** vanilla Mth.triangleWave */
const triangleWave = (f: number, period: number) => (Math.abs(f % period - period * 0.5) - period * 0.25) / (period * 0.25)

interface Part {
  obj: any
  kind: 'bone' | 'object'
  // bone: the model space pivot and matrices of the rest pose (see applyBoneLeg in minecraft-renderer)
  pivot?: Vec
  parent?: any
  parentInv?: any
  rest?: any
  restQuat?: any
}

interface Rig {
  parts: Record<string, Part>
  // our own limb swing for models the renderer has no leg rig for (spiders)
  prev?: Vec
  swing: number
  amount: number
  checkedAt: number
  // the held bow turned upright while aiming
  bowItem?: any
}

const rigs = new WeakMap<object, Rig>()

const partName = (name: string) => name.toLowerCase().replace(/^bone_/, '')
const WANTED = /^(rightarm|leftarm|arm0|arm1|wing0|wing1|leg[0-7])$/

const buildRig = (root: any, mobName: string): Rig => {
  const parts: Record<string, Part> = {}
  const M4 = root.matrix.constructor
  root.traverse((obj: any) => {
    const name = partName(obj.name ?? '')
    if (!WANTED.test(name) || parts[name]) return
    // legs are the renderer's, except for spiders
    if (name.startsWith('leg') && !/spider/.test(mobName)) return
    if (obj.isBone) {
      const parent = new M4()
      const chain: any[] = []
      for (let p = obj.parent; p?.isBone; p = p.parent) chain.unshift(p)
      for (const b of chain) {
        b.updateMatrix()
        parent.multiply(b.matrix)
      }
      obj.updateMatrix()
      parts[name] = { obj, kind: 'bone', pivot: obj.position.clone(), parent, parentInv: parent.clone().invert(), rest: obj.matrix.clone() }
    } else {
      parts[name] = { obj, kind: 'object', restQuat: obj.quaternion.clone() }
    }
  })
  return { parts, swing: 0, amount: 0, checkedAt: 0 }
}

let tmp: { M4: any, Euler: any, Quat: any, a: any, b: any, c: any, e: any, q: any } | undefined
/** pose a part with a vanilla rotation (Java model space: y down, applied z, then y, then x) */
const pose = (part: Part | undefined, [x, y, z]: Rot) => {
  if (!part) return
  const { obj } = part
  if (!tmp) {
    const M4 = obj.matrix.constructor
    const Euler = obj.rotation.constructor
    const Quat = obj.quaternion.constructor
    tmp = { M4, Euler, Quat, a: new M4(), b: new M4(), c: new M4(), e: new Euler(), q: new Quat() }
  }
  // three.js models are y up: the x and z rotations change sign
  tmp.e.set(-x, y, -z, 'ZYX')
  if (part.kind === 'object') {
    tmp.q.setFromEuler(tmp.e)
    obj.quaternion.copy(part.restQuat).multiply(tmp.q)
    return
  }
  const p = part.pivot!
  tmp.a.makeTranslation(p.x, p.y, p.z)
  tmp.a.multiply(tmp.b.makeRotationFromEuler(tmp.e))
  tmp.a.multiply(tmp.c.makeTranslation(-p.x, -p.y, -p.z))
  tmp.b.copy(part.parentInv).multiply(tmp.a).multiply(part.parent).multiply(part.rest)
  tmp.b.decompose(obj.position, obj.quaternion, obj.scale)
}

// Arrows (and tridents) point the way they fly, like vanilla's ArrowRenderer. The renderer only turns them by the
// entity yaw (sideways, as the server sends a mob style yaw) and never tilts them, and it draws the model 0.9 below
// the arrow. The model lies along x with the head at +x: aim +x along the direction of travel, taken from how the
// arrow moved, or from its spawn yaw / pitch before it has moved.
const PROJECTILES = new Set(['arrow', 'spectral_arrow', 'trident'])
const flights = new WeakMap<object, { last: Vec, dir?: Vec }>()
let projTmp: { q: any, e: any } | undefined
const orientProjectile = (root: any, entity: any) => {
  const mesh = root.children?.find((c: any) => c.name === 'mesh') ?? root.children?.[0]
  if (!mesh) return
  const pos = entity.position
  let flight = flights.get(root)
  if (!flight) {
    flight = { last: { x: pos.x, y: pos.y, z: pos.z } }
    flights.set(root, flight)
  }
  const dx = pos.x - flight.last.x
  const dy = pos.y - flight.last.y
  const dz = pos.z - flight.last.z
  const moved = Math.hypot(dx, dy, dz)
  if (moved > 1e-4) {
    flight.dir = { x: dx / moved, y: dy / moved, z: dz / moved }
    flight.last = { x: pos.x, y: pos.y, z: pos.z }
  }
  let dir = flight.dir
  if (!dir) {
    // mineflayer's yaw 0 faces -z, pi / 2 faces -x; a positive pitch is up
    const yaw = entity.yaw ?? 0
    const pitch = entity.pitch ?? 0
    dir = { x: -Math.sin(yaw) * Math.cos(pitch), y: Math.sin(pitch), z: -Math.cos(yaw) * Math.cos(pitch) }
  }
  if (!projTmp) projTmp = { q: new mesh.quaternion.constructor(), e: new mesh.rotation.constructor() }
  // turn about y so +x heads along the horizontal direction, then tilt about z up or down
  projTmp.e.set(0, Math.atan2(-dir.z, dir.x), Math.asin(Math.max(-1, Math.min(1, dir.y))), 'YZX')
  projTmp.q.setFromEuler(projTmp.e)
  mesh.quaternion.copy(root.quaternion).invert().multiply(projTmp.q)
  mesh.position.set(0, 0, 0)
}

/** the item the renderer hung under an arm (custom_item_left / custom_item_right) */
const heldItemOf = (part: Part | undefined) => {
  let item: any
  part?.obj.traverse((obj: any) => {
    if (!item && /^custom_item/.test(obj.name ?? '')) item = obj
  })
  return item
}

// A drawn bow stands upright in front of the hands, its back to the target, tilted with the aim (vanilla's
// thirdperson_righthand bow display). The renderer holds every item the same way, which leaves a raised bow leaning
// 45 degrees forward. The bow sprite (16x16, drawn in the item mesh's xy plane, +y up) has its string along (1, 1)
// and its limbs bulging toward (-1, 1): turn the item so the string is vertical and the bulge faces the target.
let bowTmp: { q: any, q2: any, m: any, m2: any, f: any, u: any, n: any, s: any, b: any, z: any } | undefined
const holdBow = (root: any, part: Part | undefined, headX: number, rig: Rig) => {
  const item = part && heldItemOf(part)
  if (rig.bowItem && rig.bowItem !== item) {
    // stopped aiming (or the renderer replaced the item): give the item its own pose back
    const rest = rig.bowItem.userData.crafthubRestQuat
    if (rest) rig.bowItem.quaternion.copy(rest)
    rig.bowItem = undefined
  }
  if (!item) return
  const mesh = item.children?.find((c: any) => c.isMesh) ?? item.children?.[0]
  if (!mesh || !item.parent) return
  if (!bowTmp) {
    const Q = item.quaternion.constructor
    const M4 = item.matrix.constructor
    const V3 = item.position.constructor
    bowTmp = {
      q: new Q(), q2: new Q(), m: new M4(), m2: new M4(), f: new V3(), u: new V3(), n: new V3(),
      s: new V3(1, 1, 0).normalize(), b: new V3(-1, 1, 0).normalize(), z: new V3(0, 0, 1),
    }
  }
  item.userData.crafthubRestQuat ??= item.quaternion.clone()
  rig.bowItem = item
  const t = bowTmp
  root.updateMatrixWorld(true)
  // the mob faces its root's -z; aim up or down with the head
  root.getWorldQuaternion(t.q)
  t.f.set(0, 0, -1).applyQuaternion(t.q)
  t.u.set(0, 1, 0)
  const forward = t.f.clone().multiplyScalar(Math.cos(headX)).addScaledVector(t.u, -Math.sin(headX))
  t.u.multiplyScalar(Math.cos(headX)).addScaledVector(t.f, Math.sin(headX))
  t.f.copy(forward)
  t.n.crossVectors(t.u, t.f)
  // world rotation taking string -> up, bulge -> forward, sprite normal -> up x forward
  t.m.makeBasis(t.u, t.f, t.n).multiply(t.m2.makeBasis(t.s, t.b, t.z).transpose())
  t.q.setFromRotationMatrix(t.m)
  // item.quaternion = parentWorld^-1 * wanted * mesh^-1
  item.parent.getWorldQuaternion(t.q2)
  item.quaternion.copy(t.q2.invert()).multiply(t.q).multiply(t.q2.copy(mesh.quaternion).invert())
}

const attached = (obj: any, root: any) => {
  for (let p = obj; p; p = p.parent) if (p === root) return true
  return false
}

const animate = (id: string, root: any, now: number, dtTicks: number) => {
  const entity = bot.entities[id as any] as any
  const name: string | undefined = entity?.name
  if (!name || entity.type === 'player' && name !== 'player') return
  if (PROJECTILES.has(name)) {
    orientProjectile(root, entity)
    return
  }
  let rig = rigs.get(root)
  // the renderer rebuilds a model now and then (equipment, skins): start over with the new parts
  if (rig && now - rig.checkedAt > 1000) {
    rig.checkedAt = now
    if (Object.values(rig.parts).some(part => !attached(part.obj, root))) rig = undefined
  }
  if (!rig) {
    rig = buildRig(root, name)
    rig.checkedAt = now
    rigs.set(root, rig)
  }
  const { parts } = rig
  if (Object.keys(parts).length === 0) return

  // limbSwing / limbSwingAmount: the renderer's (same as its legs), or our own from how far the model moved
  let swing: number
  let amount: number
  const legAnimation = root.userData?._legAnimation
  if (legAnimation && Number.isFinite(legAnimation.limbSwing)) {
    swing = legAnimation.limbSwing
    amount = legAnimation.limbSwingAmount ?? 0
  } else {
    const pos = root.position
    if (rig.prev && dtTicks > 0) {
      const moved = Math.hypot(pos.x - rig.prev.x, pos.z - rig.prev.z) / dtTicks
      const target = Math.min(moved * 4, 1)
      rig.amount += (target - rig.amount) * (1 - 0.6 ** dtTicks)
      rig.swing += rig.amount * dtTicks
    }
    rig.prev = { x: pos.x, y: pos.y, z: pos.z }
    swing = rig.swing
    amount = rig.amount
  }
  const age = now / 50

  // a hostile mob is after the local player when they are close and can be attacked
  const me = bot.entity
  const gameMode = bot.game?.gameMode
  const aggressive = HOSTILE_AIM.has(name) && !!me && (gameMode === 'survival' || gameMode === 'adventure') &&
    entity.position.distanceTo(me.position) < 16

  if (HUMANOIDS.has(name)) {
    let aimBow: { part: Part | undefined, headX: number } | undefined
    let right: Rot = [Math.cos(swing * 0.6662 + PI) * 2 * amount * 0.5, 0, 0]
    let left: Rot = [Math.cos(swing * 0.6662) * 2 * amount * 0.5, 0, 0]
    if (ZOMBIES.has(name)) {
      const raised = -PI / (aggressive ? 1.5 : 2.25)
      right = [raised, -0.1, 0]
      left = [raised, 0.1, 0]
    } else if (SKELETONS.has(name) && aggressive && entity.heldItem?.name === 'bow') {
      // ArmPose.BOW_AND_ARROW: both arms held out at the target, tilted with the head (xRot: looking down is positive)
      // up or down at the player. The bow arm points nearly straight (0.1 in), the other hand comes across (0.5 in) to
      // draw the string. yRot turns a "left" named arm inward when positive and a "right" named one when negative
      // (this renderer's models are named mirrored, and its bow hangs on the "left" bone: go by the bow, not the name)
      const eye = entity.position.y + (entity.height ?? 1.99) * 0.85
      const target = me!.position.y + (me!.height ?? 1.8) * 0.85
      const level = Math.hypot(me!.position.x - entity.position.x, me!.position.z - entity.position.z)
      const headX = Math.max(-1, Math.min(1, -Math.atan2(target - eye, level)))
      const bowOnLeft = !!heldItemOf(parts.leftarm) || !heldItemOf(parts.rightarm)
      right = [-PI / 2 + headX, bowOnLeft ? -0.5 : -0.1, 0]
      left = [-PI / 2 + headX, bowOnLeft ? 0.1 : 0.5, 0]
      aimBow = { part: bowOnLeft ? parts.leftarm : parts.rightarm, headX }
    } else if (name === 'enderman') {
      right[0] *= 0.5
      left[0] *= 0.5
    }
    // AnimationUtils.bobArms
    const bobZ = Math.cos(age * 0.09) * 0.05 + 0.05
    const bobX = Math.sin(age * 0.067) * 0.05
    right = [right[0] + bobX, right[1], right[2] + bobZ]
    left = [left[0] - bobX, left[1], left[2] - bobZ]
    pose(parts.rightarm, right)
    pose(parts.leftarm, left)
    holdBow(root, aimBow?.part, aimBow?.headX ?? 0, rig)
    return
  }

  if (name === 'iron_golem') {
    const wave = 1.5 * triangleWave(swing, 13)
    pose(parts.arm0, [(-0.2 + wave) * amount, 0, 0])
    pose(parts.arm1, [(-0.2 - wave) * amount, 0, 0])
    return
  }

  if (name === 'spider' || name === 'cave_spider') {
    // legs 0/1 hind (right/left) .. 6/7 front, SpiderModel's walk on top of the resting spread
    const yaw = (phase: number) => -(Math.cos(swing * 0.6662 * 2 + phase) * 0.4) * amount
    const lift = (phase: number) => Math.abs(Math.sin(swing * 0.6662 + phase) * 0.4) * amount
    const phases = [0, PI, PI / 2, PI * 1.5]
    for (let pair = 0; pair < 4; pair++) {
      const y = yaw(phases[pair]!)
      const z = lift(phases[pair]!)
      pose(parts[`leg${pair * 2}`], [0, y, z])
      pose(parts[`leg${pair * 2 + 1}`], [0, -y, -z])
    }
    return
  }

  if (name === 'chicken' && (parts.wing0 || parts.wing1)) {
    // ChickenModel: the wings flap while it's in the air
    const flying = entity.onGround === false || Math.abs(entity.velocity?.y ?? 0) > 0.1
    const flap = flying ? (Math.sin(age * 1.5) + 1) * 0.6 : 0
    pose(parts.wing0, [0, 0, flap])
    pose(parts.wing1, [0, 0, -flap])
  }
}

// The red hurt tint (vanilla: the whole model is tinted red for the 10 ticks of hurtTime).
// The renderer's own (handleDamageEvent) remembers the color the model has when hit and fades back to it: a hit while
// still red from the last one (fast sword hits, fire, lava) kept the mob red for good. Here the real colors are kept
// once per mesh (on its own copy of the material, so other mobs of the kind don't turn red too) and put back on time.
const HURT_COLOR = 0xff_4c_4c
const HURT_MS = 500
const hurtUntil = new Map<any, number>()
const meshesOf = (root: any) => {
  const meshes: any[] = []
  const model = root?.children?.find((c: any) => c.name === 'mesh')
  model?.traverse((obj: any) => {
    if (obj.isMesh && obj.material) meshes.push(obj)
  })
  return meshes
}
export const flashEntityRed = (entityId: number | string) => {
  const root = (globalThis as any).world?.entities?.entities?.[entityId]
  if (!root) return
  for (const mesh of meshesOf(root)) {
    if (!mesh.userData.hurtColors) {
      mesh.material = Array.isArray(mesh.material) ? mesh.material.map((m: any) => m.clone()) : mesh.material.clone()
      const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
      mesh.userData.hurtColors = materials.map((m: any) => m.color?.clone())
    }
    for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) m.color?.set(HURT_COLOR)
  }
  hurtUntil.set(root, performance.now() + HURT_MS)
}
const endHurtTints = (now: number) => {
  for (const [root, until] of hurtUntil) {
    if (now < until) continue
    hurtUntil.delete(root)
    for (const mesh of meshesOf(root)) {
      const colors = mesh.userData.hurtColors
      if (!colors) continue
      const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
      materials.forEach((m: any, i: number) => colors[i] && m.color?.copy(colors[i]))
    }
  }
}

let last = 0
const frame = (now: number) => {
  requestAnimationFrame(frame)
  const dtTicks = last ? Math.min((now - last) / 50, 4) : 0
  last = now
  if (hurtUntil.size) endHurtTints(performance.now())
  const entities = (globalThis as any).world?.entities?.entities as Record<string, any> | undefined
  if (!entities || typeof bot === 'undefined' || !bot?.entities) return
  for (const [id, root] of Object.entries(entities)) {
    if (!root?.visible) continue
    try {
      animate(id, root, now, dtTicks)
    } catch (err) {
      // a model the animations don't understand: leave it as the renderer made it
      rigs.set(root, { parts: {}, swing: 0, amount: 0, checkedAt: now })
    }
  }
}
requestAnimationFrame(frame)
