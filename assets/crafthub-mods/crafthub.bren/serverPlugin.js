/*
 * Bren for CraftHub: the world (server) side of the guns.
 *
 * A port of "Bren" by SniffVillage (https://github.com/SniffVillage/Bren),
 * Copyright (c) 2025 SniffVillage, released under the MIT License (full text in LICENSE-Bren.txt next to this file).
 * Gun stats, recipes, textures, models and sounds come from Bren; the code is rewritten for CraftHub's in-browser server.
 *
 * Bren items are vanilla "carrier" items (carrot on a stick, prismarine shard, ...) that carry their Bren data in NBT
 * (so they survive saving) and get their look from the custom_model_data component + the Bren resource pack.
 */

const PACK_PATH = '/crafthub-mods/crafthub.bren/bren-pack.zip'

const IRON_DURABILITY = 250 * 1.5
const NETHERITE_DURABILITY = 2031 * 1.5

/** fireRate / reload are in ticks (1/20 s), spread in degrees, bullet speed in blocks per tick (Bren's values) */
const GUNS = {
  machine_gun: { name: 'Machine Gun', kind: 'mag', mags: ['magazine'], damage: 4.5, fireRate: 3, recoil: 9, auto: true, sound: 'bren.machine_gun.shoot', cmd: 1, cmdLoaded: 2 },
  auto_gun: { name: 'Auto-Gun', kind: 'mag', mags: ['magazine'], damage: 5.5, fireRate: 5, recoil: 12, auto: true, sound: 'bren.auto_gun.shoot', cmd: 3, cmdLoaded: 4 },
  rifle: { name: 'Rifle', kind: 'mag', mags: ['short_magazine'], damage: 10, fireRate: 20, recoil: 22, sound: 'bren.rifle.shoot', cmd: 5, cmdLoaded: 6 },
  shotgun: { name: 'Shotgun', kind: 'tube', ammo: 'shell', capacity: 8, reload: 13, damage: 4, pellets: 5, spread: 5, speed: 1.8, life: 9, fireRate: 20, recoil: 25, sound: 'bren.shotgun.shoot', insertSound: 'bren.shotgun.shell_insert', fullSound: 'bren.shotgun.rack', cmd: 7 },
  revolver: { name: 'Revolver', kind: 'tube', ammo: 'bullet', capacity: 6, reload: 16, damage: 8, fireRate: 15, recoil: 15, sound: 'bren.revolver.shoot', insertSound: 'bren.revolver.bullet_insert', fullSound: 'bren.revolver.reload', cmd: 8 },
}
const NETHERITE = {
  machine_gun: { damage: 5 },
  auto_gun: { damage: 6, fireRate: 4 },
  rifle: { damage: 11 },
  shotgun: { damage: 4.5, speed: 1.5 },
  revolver: { damage: 8.5 },
}
for (const [id, gun] of Object.entries({ ...GUNS })) {
  gun.durability = IRON_DURABILITY
  GUNS[`netherite_${id}`] = {
    ...gun,
    ...NETHERITE[id],
    name: `Netherite ${gun.name}`,
    durability: NETHERITE_DURABILITY,
    cmd: gun.cmd + 10,
    cmdLoaded: gun.cmdLoaded && gun.cmdLoaded + 10,
  }
}

const ITEMS = {
  magazine: { name: 'Magazine', carrier: 'carrot_on_a_stick', capacity: 20, cmd: 21, cmdFull: 22 },
  short_magazine: { name: 'Short Magazine', carrier: 'carrot_on_a_stick', capacity: 6, cmd: 23, cmdFull: 24 },
  bullet: { name: 'Bullet', carrier: 'prismarine_shard', cmd: 1 },
  shell: { name: 'Shell', carrier: 'prismarine_crystals', cmd: 1 },
  metal_tube: { name: 'Metal Tube', carrier: 'nautilus_shell', cmd: 1 },
  auto_loader_contraption: { name: 'AutoLoader Contraption', carrier: 'heart_of_the_sea', cmd: 1 },
}

/** Bren's crafting table recipes. `#logs` / `#planks` are item tags, `bren:x` a Bren item. */
const RECIPES = [
  { result: 'bullet', count: 12, pattern: [' MI', 'MGM', ' M '], key: { M: 'gold_ingot', I: 'copper_ingot', G: 'gunpowder' } },
  { result: 'shell', count: 8, pattern: [' PN', 'MNP', 'GM '], key: { M: 'gold_ingot', P: 'paper', G: 'gunpowder', N: 'iron_nugget' } },
  { result: 'magazine', pattern: ['IMI', ' I '], key: { M: 'bowl', I: 'iron_nugget' } },
  { result: 'short_magazine', pattern: ['IMI'], key: { M: 'bowl', I: 'iron_nugget' } },
  { result: 'metal_tube', count: 2, pattern: ['TTT', '   ', 'TTT'], key: { T: 'iron_ingot' } },
  // Bren gets the AutoLoader Contraption from its Gunsmith villager, which CraftHub doesn't have: this recipe replaces it
  { result: 'auto_loader_contraption', pattern: [' R ', 'IPI', ' R '], key: { R: 'redstone', I: 'iron_ingot', P: 'piston' } },
  { result: 'machine_gun', pattern: ['T  ', 'PFM', ' IP'], key: { M: 'bren:auto_loader_contraption', I: 'iron_ingot', T: 'bren:metal_tube', F: 'iron_block', P: '#logs' } },
  { result: 'auto_gun', pattern: ['TP ', ' FM', ' IP'], key: { M: 'bren:auto_loader_contraption', I: 'iron_ingot', T: 'bren:metal_tube', F: 'iron_block', P: '#logs' } },
  { result: 'rifle', pattern: ['TI ', 'PFM', ' LP'], key: { M: 'bren:auto_loader_contraption', I: 'iron_ingot', T: 'bren:metal_tube', F: 'iron_block', L: 'lever', P: '#logs' } },
  { result: 'shotgun', pattern: ['T  ', 'TFM', ' PP'], key: { M: 'bren:auto_loader_contraption', T: 'bren:metal_tube', F: 'iron_block', P: '#logs' } },
  { result: 'revolver', pattern: ['T  ', 'II ', 'IMP'], key: { M: 'bren:auto_loader_contraption', I: 'iron_ingot', T: 'bren:metal_tube', P: '#logs' } },
  // Bren upgrades guns on the smithing table; here the gun + a netherite ingot in the crafting grid do it
  ...['machine_gun', 'auto_gun', 'rifle', 'shotgun', 'revolver'].map(id => ({ result: `netherite_${id}`, shapeless: [`bren:${id}`, 'netherite_ingot'], upgradeFrom: id })),
]

const RECIPE_HELP = [
  'Bren recipes (crafting table):',
  'Bullet x12: gold ingots + copper ingot + gunpowder',
  'Shell x8: gold ingots + paper + iron nuggets + gunpowder',
  'Magazine: bowl + 3 iron nuggets  |  Short Magazine: iron nugget, bowl, iron nugget',
  'Metal Tube x2: two rows of 3 iron ingots (empty row between)',
  'AutoLoader Contraption: piston + 2 iron ingots + 2 redstone (plus shape)',
  'Guns: metal tube + iron block + AutoLoader + logs (+ iron / lever), as in Bren',
  'Netherite gun: gun + netherite ingot',
  'Shoot: right-click.  Reload: R (or sneak + right-click).  Fill a magazine: right-click it with bullets in your inventory.',
]

// ---------------------------------------------------------------------------------------------- NBT data

const getData = (item) => {
  const tag = item?.nbt?.value?.bren
  if (!tag || tag.type !== 'compound') return null
  const data = {}
  for (const [key, value] of Object.entries(tag.value)) data[key] = value.value
  return data
}

const textComponent = (text) => ({ type: 'compound', name: '', value: { text: { type: 'string', value: text } } })

const capacityOf = (data) => {
  const gun = GUNS[data.id]
  if (gun?.kind === 'tube') return gun.capacity
  if (gun?.kind === 'mag') return data.mag ? ITEMS[data.mag].capacity : 0
  return ITEMS[data.id]?.capacity ?? 0
}

const describe = (data) => {
  const gun = GUNS[data.id]
  if (gun) {
    if (gun.kind === 'mag' && !data.mag) return `${gun.name} [no magazine]`
    return `${gun.name} [${data.ammo ?? 0}/${capacityOf(data)}]`
  }
  const def = ITEMS[data.id]
  if (!def) return data.id
  return def.capacity ? `${def.name} [${data.ammo ?? 0}/${def.capacity}]` : def.name
}

const modelNumber = (data) => {
  const gun = GUNS[data.id]
  if (gun) return gun.kind === 'mag' && data.mag ? gun.cmdLoaded : gun.cmd
  const def = ITEMS[data.id]
  if (!def) return 0
  return def.cmdFull && (data.ammo ?? 0) > 0 ? def.cmdFull : def.cmd
}

/** gives the item its Bren look and name (item components are what 1.21.4 clients render) */
const applyComponents = (item) => {
  const data = getData(item)
  if (!data) return false
  const components = (item.components ?? []).filter(c => c.type !== 'custom_model_data' && c.type !== 'item_name')
  components.push({ type: 'custom_model_data', data: { floats: [modelNumber(data)], flags: [], strings: [], colors: [] } })
  components.push({ type: 'item_name', data: textComponent(describe(data)) })
  item.components = components
  if (item.componentMap) {
    item.componentMap = new Map(components.map(c => [c.type, c]))
  }
  item.removedComponents ??= []
  return true
}

const setData = (item, data) => {
  const value = {}
  for (const [key, v] of Object.entries(data)) {
    if (v === undefined || v === null || v === '') continue
    value[key] = typeof v === 'string' ? { type: 'string', value: v } : { type: 'int', value: Math.round(v) }
  }
  if (!item.nbt || item.nbt.type !== 'compound') item.nbt = { type: 'compound', name: '', value: {} }
  item.nbt.value.bren = { type: 'compound', value }
  // worlds older than 1.20.5 send NBT instead of components: the same look through CustomModelData and display.Name
  item.nbt.value.CustomModelData = { type: 'int', value: modelNumber(data) }
  item.nbt.value.display = { type: 'compound', value: { Name: { type: 'string', value: JSON.stringify({ text: describe(data), italic: false }) } } }
  applyComponents(item)
  return item
}

// ---------------------------------------------------------------------------------------------- plugin

let serverRef
let Vec3
const bullets = []
const pendingHits = new Map()
let stepping = false

const send = (player, packet, data) => {
  try {
    player._client.write(packet, data)
  } catch (err) {
    console.warn(`[bren] could not send ${packet}`, err)
  }
}

const particles = (serv, world, pos, type, count = 1, spread = 0, speed = 0) => {
  const players = serv.getNearby?.({ world, position: pos, radius: 64 }) ?? serv.players ?? []
  for (const p of players) {
    send(p, 'world_particles', {
      longDistance: false,
      alwaysShow: false,
      x: pos.x,
      y: pos.y,
      z: pos.z,
      offsetX: spread,
      offsetY: spread,
      offsetZ: spread,
      velocityOffset: speed,
      amount: count,
      particle: { type, data: null },
    })
  }
}

const playSound = (serv, name, world, pos, volume = 1, pitch = 1, radius = 48) => {
  try {
    serv.playSound(name, world, pos, { volume, pitch, radius, soundCategory: 'player' })
  } catch (err) {
    console.warn('[bren] sound failed', name, err)
  }
}

const directionOf = (yawDeg, pitchDeg) => {
  const yaw = yawDeg * Math.PI / 180
  const pitch = pitchDeg * Math.PI / 180
  return new Vec3(-Math.sin(yaw) * Math.cos(pitch), -Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch))
}

/** distance along the segment where it enters the box, or null */
const segmentBoxHit = (from, dir, length, min, max) => {
  let t0 = 0
  let t1 = length
  for (const axis of ['x', 'y', 'z']) {
    if (Math.abs(dir[axis]) < 1e-9) {
      if (from[axis] < min[axis] || from[axis] > max[axis]) return null
      continue
    }
    let ta = (min[axis] - from[axis]) / dir[axis]
    let tb = (max[axis] - from[axis]) / dir[axis]
    if (ta > tb) [ta, tb] = [tb, ta]
    t0 = Math.max(t0, ta)
    t1 = Math.min(t1, tb)
    if (t0 > t1) return null
  }
  return t0
}

const stepBullet = async (serv, bullet) => {
  const steps = Math.max(1, Math.ceil(bullet.speed / 0.5))
  const stepLength = bullet.speed / steps
  const targets = Object.values(serv.entities).filter(e => e !== bullet.shooter && e.world === bullet.world
    && (e.type === 'mob' || e.type === 'player') && !e.dead && (e.health === undefined || e.health > 0)
    && e.position && e.position.distanceTo(bullet.pos) < bullet.speed + 4)
  for (let i = 0; i < steps; i++) {
    let nearest = null
    for (const target of targets) {
      const width = (target.size?.x ?? 0.6) + 0.3
      const height = (target.size?.y ?? 1.8) + 0.15
      const min = new Vec3(target.position.x - width / 2, target.position.y, target.position.z - width / 2)
      const max = new Vec3(target.position.x + width / 2, target.position.y + height, target.position.z + width / 2)
      const t = segmentBoxHit(bullet.pos, bullet.dir, stepLength, min, max)
      if (t !== null && (!nearest || t < nearest.t)) nearest = { t, target }
    }
    if (nearest) {
      const hit = pendingHits.get(nearest.target) ?? { damage: 0, shooter: bullet.shooter, from: bullet.origin }
      hit.damage += bullet.damage
      pendingHits.set(nearest.target, hit)
      particles(serv, bullet.world, bullet.pos.plus(bullet.dir.scaled(nearest.t)), 'crit', 4, 0.1, 0.2)
      return false
    }
    const next = bullet.pos.plus(bullet.dir.scaled(stepLength))
    const blockPos = next.floored()
    let block
    try {
      block = serv.mcData.blocksByStateId[await bullet.world.getBlockStateId(blockPos)]
    } catch {
      block = undefined
    }
    if (block && block.boundingBox === 'block') {
      if (/glass/.test(block.name) && block.name !== 'tinted_glass' && bullet.breaksGlass) {
        try {
          serv.setBlock(bullet.world, blockPos, 0)
          playSound(serv, 'block.glass.break', bullet.world, blockPos.offset(0.5, 0.5, 0.5))
        } catch (err) {
          console.warn('[bren] could not break glass', err)
        }
      } else {
        particles(serv, bullet.world, next, 'poof', 2, 0.05, 0.02)
      }
      return false
    }
    bullet.pos = next
    if (i % 2 === 1) particles(serv, bullet.world, next, 'crit', 1, 0, 0)
  }
  bullet.life--
  return bullet.life > 0
}

const tickBullets = async (serv) => {
  if (stepping || !Vec3) return
  stepping = true
  try {
    for (const bullet of [...bullets]) {
      // eslint-disable-next-line no-await-in-loop
      const alive = await stepBullet(serv, bullet)
      if (!alive) bullets.splice(bullets.indexOf(bullet), 1)
    }
    for (const [target, hit] of pendingHits) {
      target.lastHurt = 0 // guns hit faster than the 0.5 s hurt cooldown
      target.attackedBy?.(hit.shooter, hit.damage)
      serv.hurt(target, hit.damage, { source: hit.shooter, from: hit.from, knockback: 1.5 })
    }
  } catch (err) {
    console.warn('[bren] bullet tick failed', err)
  } finally {
    pendingHits.clear()
    stepping = false
  }
}

export const server = (serv) => {
  serverRef = serv
  const setup = () => {
    // components are rebuilt from NBT whenever an item is sent (items loaded from a save only have the NBT)
    const Item = serv.PrismarineItem
    if (Item && !Item.brenPatched) {
      const original = Item.toNotch
      Item.toNotch = function (item, ...rest) {
        if (item && getData(item)) applyComponents(item)
        return original.call(this, item, ...rest)
      }
      Item.brenPatched = true
    }

    serv.on('tick', () => {
      void tickBullets(serv)
    })

    serv.commands?.add({
      base: 'bren',
      info: 'Bren guns: /bren recipes, /bren give <item> [count] (cheats)',
      usage: '/bren [recipes | give <item> [count]]',
      onlyPlayer: true,
      op: false,
      parse (str) {
        return str.trim().split(/\s+/).filter(Boolean)
      },
      action (args, ctx) {
        const player = ctx.player
        if (args[0] === 'give') {
          if (!player.op) {
            player.chat('/bren give needs cheats (turn on Allow Cheats when creating the world)')
            return
          }
          const id = (args[1] ?? '').replace(/^bren:/, '')
          if (!GUNS[id] && !ITEMS[id]) {
            player.chat(`Bren items: ${[...Object.keys(GUNS), ...Object.keys(ITEMS)].join(', ')}`)
            return
          }
          const count = Math.max(1, Math.min(64, Number(args[2]) || 1))
          player.brenGive(id, count)
          player.chat(`Gave ${count} ${describe({ id })}`)
          return
        }
        for (const line of RECIPE_HELP) player.chat(line)
      },
    })
  }
  if (serv.PrismarineItem && serv.commands) {
    setup()
  } else {
    let tries = 0
    const waitForServer = () => {
      if ((serv.PrismarineItem && serv.commands) || tries++ > 100) setup()
      else setTimeout(waitForServer, 50)
    }
    waitForServer()
  }
}

export const player = (player, serv) => {
  // the position is only readable once the player is ready (reading it during login kicks the player), so Vec3 is taken on the first shot
  const ensureVec3 = () => {
    if (Vec3) return true
    try {
      Vec3 = player.position.constructor
    } catch {}
    return !!Vec3
  }
  const state = { yaw: 0, pitch: 0, nextFire: 0, triggerUntil: -1, sneaking: false, reload: null }
  const breaksGlass = true

  const Item = () => serv.PrismarineItem
  const now = () => serv.tickCount ?? Math.floor(Date.now() / 50)
  const heldSlot = () => 36 + player.heldItemSlot
  const creative = () => player.gameMode === 1

  const makeItem = (id, count = 1, extra = {}) => {
    const def = GUNS[id] ?? ITEMS[id]
    const carrier = serv.mcData.itemsByName[def.carrier ?? 'carrot_on_a_stick']
    const item = new (Item())(carrier.id, count, 0, null)
    return setData(item, { id, ...extra })
  }

  const update = (slot, item) => player.inventory.updateSlot(slot, item)

  const inventorySlots = () => {
    const out = []
    for (let slot = player.inventory.inventoryStart ?? 9; slot < player.inventory.slots.length; slot++) {
      const item = player.inventory.slots[slot]
      const data = item && getData(item)
      if (data) out.push({ slot, item, data })
    }
    return out
  }

  const count = (id) => inventorySlots().filter(s => s.data.id === id).reduce((n, s) => n + s.item.count, 0)

  const take = (id, amount) => {
    let left = amount
    for (const { slot, item, data } of inventorySlots()) {
      if (data.id !== id || left <= 0) continue
      const used = Math.min(left, item.count)
      left -= used
      item.count -= used
      update(slot, item.count > 0 ? item : null)
    }
    return amount - left
  }

  /** puts items in the inventory (stacking bullets / shells), returns how many did not fit */
  const give = (id, amount = 1, extra = {}) => {
    const def = GUNS[id] ?? ITEMS[id]
    const stackSize = serv.mcData.itemsByName[def.carrier ?? 'carrot_on_a_stick']?.stackSize ?? 1
    let left = amount
    if (stackSize > 1) {
      for (const { slot, item, data } of inventorySlots()) {
        if (data.id !== id || item.count >= stackSize || left <= 0) continue
        const add = Math.min(left, stackSize - item.count)
        item.count += add
        left -= add
        update(slot, item)
      }
    }
    while (left > 0) {
      const slot = player.inventory.firstEmptyInventorySlot()
      if (slot === null || slot === undefined) break
      const add = Math.min(left, stackSize)
      update(slot, makeItem(id, add, extra))
      left -= add
    }
    return left
  }
  player.brenGive = (id, amount) => give(id, amount)

  const held = () => {
    const slot = heldSlot()
    const item = player.inventory.slots[slot]
    const data = item && getData(item)
    return data ? { slot, item, data } : null
  }

  const actionBar = (text) => {
    try {
      serv.sendActionBar?.(player, text)
    } catch {}
  }

  const showAmmo = () => {
    const h = held()
    if (!h || !GUNS[h.data.id]) return
    const gun = GUNS[h.data.id]
    if (creative()) {
      actionBar(`${gun.name}: creative, no ammo needed`)
    } else if (gun.kind === 'mag' && !h.data.mag) {
      actionBar(`${gun.name}: no magazine, press R`)
    } else {
      const spare = gun.kind === 'tube' ? count(gun.ammo) : inventorySlots().filter(s => gun.mags.includes(s.data.id) && (s.data.ammo ?? 0) > 0).length
      actionBar(`${gun.name}: ${h.data.ammo ?? 0}/${capacityOf(h.data)}  (${gun.kind === 'tube' ? `${spare} ${gun.ammo}s` : `${spare} loaded mags`} left)`)
    }
  }

  const recoil = (amount) => {
    const NodeBuffer = globalThis.Buffer
    if (!NodeBuffer) return
    const buf = NodeBuffer.alloc(4)
    buf.writeFloatBE(amount, 0)
    send(player, 'custom_payload', { channel: 'bren:recoil', data: buf })
  }

  const fire = () => {
    const h = held()
    const gun = h && GUNS[h.data.id]
    if (!gun || player.gameMode === 3 || !ensureVec3()) return false
    const tick = now()
    if (tick < state.nextFire) return false
    state.reload = null
    const data = { ...h.data }
    if (!creative()) {
      if ((data.ammo ?? 0) <= 0) {
        state.nextFire = tick + 6
        playSound(serv, 'block.dispenser.fail', player.world, player.position, 0.6, 1.6, 8)
        showAmmo()
        return false
      }
      data.ammo -= 1
      data.used = (data.used ?? 0) + 1
    }
    state.nextFire = tick + gun.fireRate
    if (!creative() && data.used >= gun.durability) {
      update(h.slot, null)
      playSound(serv, 'entity.item.break', player.world, player.position)
    } else {
      update(h.slot, setData(h.item, data))
    }

    const eye = player.position.offset(0, 1.62, 0)
    const dir = directionOf(state.yaw, state.pitch)
    const pitch = 1 - (Math.random() - 0.5) / 8
    playSound(serv, gun.sound, player.world, eye, 2, pitch, 96)
    particles(serv, player.world, eye.plus(dir.scaled(1)), 'smoke', 3, 0.03, 0.01)
    for (let i = 0; i < (gun.pellets ?? 1); i++) {
      const spread = gun.spread ?? 0
      const yaw = state.yaw + (Math.random() - 0.5) * 2 * spread
      const pitchDeg = state.pitch + (Math.random() - 0.5) * 2 * spread
      bullets.push({
        world: player.world,
        shooter: player,
        origin: player.position.clone(),
        pos: eye.clone(),
        dir: directionOf(yaw, pitchDeg),
        speed: gun.speed ?? 3.5,
        life: gun.life ?? 35,
        damage: gun.damage,
        breaksGlass,
      })
    }
    recoil(gun.recoil)
    showAmmo()
    return true
  }

  const fillMagazine = (h) => {
    const def = ITEMS[h.data.id]
    const missing = def.capacity - (h.data.ammo ?? 0)
    if (missing <= 0) {
      actionBar(`${def.name} is full`)
      return
    }
    const added = creative() ? missing : take('bullet', missing)
    if (!added) {
      actionBar('No bullets in your inventory')
      return
    }
    // the magazine may have moved slots if a bullet stack was in front of it: re-read the held slot
    const item = player.inventory.slots[h.slot]
    if (!item || getData(item)?.id !== h.data.id) return
    update(h.slot, setData(item, { ...h.data, ammo: (h.data.ammo ?? 0) + added }))
    playSound(serv, 'bren.revolver.bullet_insert', player.world, player.position)
    actionBar(`${def.name}: ${(h.data.ammo ?? 0) + added}/${def.capacity}`)
  }

  const reload = () => {
    const h = held()
    const gun = h && GUNS[h.data.id]
    if (!gun) return
    const tick = now()
    if (gun.kind === 'tube') {
      if ((h.data.ammo ?? 0) >= gun.capacity) return showAmmo()
      if (!creative() && count(gun.ammo) === 0) return actionBar(`No ${gun.ammo}s in your inventory`)
      state.reload = { slot: h.slot, next: tick + gun.reload }
      playSound(serv, gun.insertSound, player.world, player.position)
      return
    }
    if (tick < state.nextFire) return
    const data = { ...h.data }
    let removed = null
    if (data.mag) {
      if (player.inventory.firstEmptyInventorySlot() === null || player.inventory.firstEmptyInventorySlot() === undefined) {
        return actionBar('Inventory full: no room for the magazine')
      }
      removed = makeItem(data.mag, 1, { ammo: data.ammo ?? 0 })
      update(player.inventory.firstEmptyInventorySlot(), removed)
      data.mag = undefined
      data.ammo = 0
      playSound(serv, 'bren.magazine_remove', player.world, player.position)
    }
    const candidates = inventorySlots().filter(s => s.item !== removed && gun.mags.includes(s.data.id) && (s.data.ammo ?? 0) > 0)
    const best = candidates.sort((a, b) => b.data.ammo - a.data.ammo)[0]
    if (best && (!removed || best.data.ammo > (getData(removed)?.ammo ?? 0))) {
      update(best.slot, null)
      data.mag = best.data.id
      data.ammo = best.data.ammo
      playSound(serv, 'bren.magazine_insert', player.world, player.position)
    } else if (!removed && creative()) {
      data.mag = gun.mags[0]
      data.ammo = ITEMS[gun.mags[0]].capacity
      playSound(serv, 'bren.magazine_insert', player.world, player.position)
    } else if (!removed) {
      actionBar(`No loaded ${gun.mags.map(m => ITEMS[m].name.toLowerCase()).join(' / ')} (right-click one to fill it with bullets)`)
      return
    }
    state.nextFire = tick + 20
    const item = player.inventory.slots[h.slot]
    if (item && getData(item)?.id === h.data.id) update(h.slot, setData(item, data))
    showAmmo()
  }

  const reloadTick = () => {
    const r = state.reload
    if (!r) return
    const h = held()
    const gun = h && GUNS[h.data.id]
    if (!gun || gun.kind !== 'tube' || h.slot !== r.slot) {
      state.reload = null
      return
    }
    if (now() < r.next) return
    const ammo = h.data.ammo ?? 0
    if (ammo >= gun.capacity || (!creative() && take(gun.ammo, 1) === 0)) {
      state.reload = null
      showAmmo()
      return
    }
    const item = player.inventory.slots[h.slot]
    update(h.slot, setData(item, { ...h.data, ammo: ammo + 1 }))
    if (ammo + 1 >= gun.capacity) {
      state.reload = null
      if (gun.fullSound) playSound(serv, gun.fullSound, player.world, player.position)
    } else {
      r.next = now() + gun.reload
      playSound(serv, gun.insertSound, player.world, player.position)
    }
    showAmmo()
  }

  const onUse = (rotation) => {
    if (rotation && Number.isFinite(rotation.x) && Number.isFinite(rotation.y)) {
      state.yaw = rotation.x
      state.pitch = rotation.y
    }
    const h = held()
    if (!h) return
    if (ITEMS[h.data.id]?.capacity) return fillMagazine(h)
    const gun = GUNS[h.data.id]
    if (!gun) return
    if (state.sneaking) return reload()
    if (gun.auto) state.triggerUntil = now() + 5
    fire()
  }

  const look = ({ yaw, pitch } = {}) => {
    if (Number.isFinite(yaw)) state.yaw = yaw
    if (Number.isFinite(pitch)) state.pitch = pitch
  }
  player._client.on('look', look)
  player._client.on('position_look', look)
  player._client.on('use_item', ({ hand, rotation } = {}) => {
    if (hand === 0 || hand === undefined) onUse(rotation)
  })
  // right-clicking a block or a mob with a gun shoots too
  player._client.on('block_place', ({ hand } = {}) => {
    if (hand === 0 || hand === undefined) onUse()
  })
  player._client.on('use_entity', ({ mouse, hand } = {}) => {
    if ((mouse === 0 || mouse === 2) && (hand === 0 || hand === undefined)) onUse()
  })
  player._client.on('entity_action', ({ actionId } = {}) => {
    if (actionId === 0 || actionId === 'start_sneaking') state.sneaking = true
    if (actionId === 1 || actionId === 'stop_sneaking') state.sneaking = false
  })
  player._client.on('player_input', ({ inputs } = {}) => {
    if (inputs && typeof inputs === 'object' && 'shift' in inputs) state.sneaking = !!inputs.shift
  })
  player._client.on('custom_payload', ({ channel } = {}) => {
    if (channel === 'bren:reload') reload()
  })
  player._client.on('held_item_slot', () => {
    state.reload = null
    state.triggerUntil = -1
    setTimeout(showAmmo, 0)
  })

  // crafting: Bren recipes are checked after every click in a crafting table
  const cellId = (item) => {
    if (!item) return null
    const data = getData(item)
    return data ? `bren:${data.id}` : item.name
  }
  const ingredientMatches = (key, cell) => {
    if (!cell) return false
    if (key === '#logs') return !cell.startsWith('bren:') && /(_log|_wood|_stem|_hyphae)$/.test(cell)
    if (key === '#planks') return /_planks$/.test(cell)
    return key === cell
  }
  const trim = (rows) => {
    const filled = []
    rows.forEach((row, y) => row.forEach((cell, x) => { if (cell) filled.push([x, y]) }))
    if (!filled.length) return []
    const xs = filled.map(f => f[0])
    const ys = filled.map(f => f[1])
    return rows.slice(Math.min(...ys), Math.max(...ys) + 1).map(row => row.slice(Math.min(...xs), Math.max(...xs) + 1))
  }
  const matchRecipe = (grid) => {
    const cells = grid.flat().filter(Boolean)
    const trimmed = trim(grid)
    for (const recipe of RECIPES) {
      if (recipe.shapeless) {
        if (cells.length !== recipe.shapeless.length) continue
        const rest = [...cells]
        const ok = recipe.shapeless.every(key => {
          const i = rest.findIndex(c => ingredientMatches(key, c))
          if (i === -1) return false
          rest.splice(i, 1)
          return true
        })
        if (ok) return recipe
        continue
      }
      const pattern = trim(recipe.pattern.map(row => [...row].map(ch => (ch === ' ' ? null : ch))))
      if (pattern.length !== trimmed.length || pattern[0].length !== trimmed[0]?.length) continue
      for (const mirror of [false, true]) {
        const ok = pattern.every((row, y) => row.every((ch, x) => {
          const cell = trimmed[y][mirror ? row.length - 1 - x : x]
          return ch === null ? !cell : ingredientMatches(recipe.key[ch], cell)
        }))
        if (ok) return recipe
      }
    }
    return null
  }
  const checkCrafting = () => {
    const window = player.customWindow
    if (!window || !String(window.type ?? '').includes('crafting') || window.slots.length < 10) return
    const grid = [0, 1, 2].map(y => [0, 1, 2].map(x => cellId(window.slots[1 + y * 3 + x])))
    const recipe = matchRecipe(grid)
    const current = window.slots[0]
    const currentData = current && getData(current)
    if (!recipe) {
      if (currentData) {
        window.slots[0] = null
        send(player, 'set_slot', { windowId: player.windowId, stateId: 1, slot: 0, item: Item().toNotch(null) })
      }
      return
    }
    if (currentData?.id === recipe.result) return
    let extra = {}
    if (recipe.upgradeFrom) {
      const source = window.slots.slice(1, 10).find(i => getData(i)?.id === recipe.upgradeFrom)
      const sourceData = getData(source) ?? {}
      extra = { ammo: sourceData.ammo, mag: sourceData.mag }
    }
    const result = makeItem(recipe.result, recipe.count ?? 1, extra)
    window.slots[0] = result
    send(player, 'set_slot', { windowId: player.windowId, stateId: 1, slot: 0, item: Item().toNotch(result) })
  }
  player._client.on('window_click', () => {
    setTimeout(checkCrafting, 0)
  })

  serv.on('tick', () => {
    if (!player._client || player._client.ended) return
    reloadTick()
    if (state.triggerUntil >= now()) {
      const h = held()
      if (h && GUNS[h.data.id]?.auto) fire()
    }
  })

  // the textures and sounds: the resource pack is served next to this plugin
  let packSent = false
  const sendPack = () => {
    if (packSent) return
    packSent = true
    const origin = globalThis.location?.origin
    if (!origin) return
    const uuid = globalThis.crypto?.randomUUID?.() ?? '9b1d7e0e-6a7c-4f53-9a1e-6f5b1e2b7c11'
    send(player, 'add_resource_pack', { uuid, url: origin + PACK_PATH, hash: '', forced: false, promptMessage: undefined })
  }
  player.once?.('spawned', () => setTimeout(sendPack, 500))
  setTimeout(sendPack, 4000)

  // items restored from the save only have their NBT: send them again with the Bren look
  setTimeout(() => {
    for (const { slot, item } of inventorySlots()) update(slot, item)
  }, 1500)
}
