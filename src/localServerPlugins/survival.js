// CraftHub: survival additions for the singleplayer (flying-squid) server.
//  - naturalSpawning: hostile mobs in the dark / at night, animals on grass, nether and end mobs, undead burn in daylight
//  - villagers: villages (found by their bell) get villagers with professions, right click one to trade
// Registered as flying-squid built-in plugins in createLocalServer.ts.
import { Vec3 } from 'vec3'

// ------------------------------------------------------------------ shared helpers

const NOT_FREE = /water|lava|fire|portal|powder_snow|cobweb|sweet_berry/

const makeWorldHelpers = (serv) => {
  const { mcData } = serv
  const blockOf = (world, x, y, z) => {
    const col = world.getLoadedColumn(Math.floor(x / 16), Math.floor(z / 16))
    if (!col || y < col.minY || y >= col.minY + col.worldHeight) return undefined
    const local = new Vec3(((x % 16) + 16) % 16, y, ((z % 16) + 16) % 16)
    return { col, local, block: mcData.blocksByStateId[col.getBlockStateId(local)] }
  }
  const isFree = (b) => !!b && (b.boundingBox === 'empty') && !NOT_FREE.test(b.name)
  const isSolid = (b) => !!b && b.boundingBox === 'block' && !/leaves|glass|ice|barrier|slab|stairs|fence|wall|bedrock|magma_block/.test(b.name)
  /** y values in [yFrom, yTo] (top down) where a mob can stand: solid below, two free blocks */
  const standable = (world, x, z, yFrom, yTo) => {
    const found = []
    for (let y = yFrom; y >= yTo; y--) {
      const head = blockOf(world, x, y + 1, z)
      if (!head || !isFree(head.block)) continue
      const feet = blockOf(world, x, y, z)
      if (!feet || !isFree(feet.block)) continue
      const below = blockOf(world, x, y - 1, z)
      if (!below || !isSolid(below.block)) continue
      found.push({ y, feet, below: below.block })
    }
    return found
  }
  const typeId = (name) => serv.entityTypeId([name])
  return { blockOf, isFree, isSolid, standable, typeId }
}

const pick = (arr) => arr[Math.floor(Math.random() * arr.length)]
const weighted = (list) => {
  const total = list.reduce((s, [, w]) => s + w, 0)
  let r = Math.random() * total
  for (const [v, w] of list) {
    r -= w
    if (r <= 0) return v
  }
  return list[0][0]
}

// ------------------------------------------------------------------ natural spawning

const HOSTILE = new Set(['zombie', 'husk', 'skeleton', 'stray', 'spider', 'cave_spider', 'creeper', 'enderman', 'witch', 'slime', 'zombified_piglin', 'magma_cube', 'piglin', 'blaze', 'ghast', 'wither_skeleton', 'drowned', 'silverfish', 'hoglin', 'piglin_brute'])
const PASSIVE = new Set(['cow', 'pig', 'sheep', 'chicken', 'rabbit', 'horse', 'mooshroom'])
const BURNS = new Set(['zombie', 'skeleton', 'stray', 'drowned', 'zombie_villager'])

const OVERWORLD_HOSTILE = [['zombie', 95], ['skeleton', 80], ['spider', 80], ['creeper', 80], ['enderman', 10], ['witch', 5]]
const NETHER_HOSTILE = [['zombified_piglin', 60], ['piglin', 25], ['magma_cube', 10], ['enderman', 5]]
const PASSIVE_MIX = [['cow', 8], ['pig', 10], ['sheep', 12], ['chicken', 10]]

const HOSTILE_CAP = 18
const PASSIVE_CAP = 10
const TOTAL_CAP = 70

const isNight = (time) => time >= 13000 && time <= 23000

const naturalSpawning = {
  server (serv, options) {
    const h = makeWorldHelpers(serv)
    const maxEntities = Math.min(TOTAL_CAP, (options?.['max-entities'] ?? 100) - 10)
    const mobs = () => Object.values(serv.entities).filter(e => e.type === 'mob' && !e.dead)

    const near = (list, player, range, set) => list.filter(m => set.has(m.name) && m.world === player.world && m.position.distanceTo(player.position) < range).length

    const spawnOne = (name, world, x, y, z) => {
      const id = h.typeId(name)
      if (id === undefined) return undefined
      return serv.spawnMob(id, world, new Vec3(x + 0.5, y, z + 0.5), { yaw: Math.random() * 360, pitch: 0, velocity: new Vec3(0, 0, 0) })
    }

    /** a random spot 24-48 blocks around the player, `tries` times */
    const spot = (player) => {
      const a = Math.random() * Math.PI * 2
      const d = 24 + Math.random() * 24
      return [Math.floor(player.position.x + Math.cos(a) * d), Math.floor(player.position.z + Math.sin(a) * d)]
    }

    const tryHostile = (player, all) => {
      const world = player.world
      const env = world.environment ?? (world === serv.netherworld ? 'nether' : world === serv.endworld ? 'end' : 'normal')
      if (near(all, player, 64, HOSTILE) >= HOSTILE_CAP) return
      const [x, z] = spot(player)
      const py = Math.floor(player.position.y)
      const candidates = h.standable(world, x, z, py + 20, py - 24)
      if (candidates.length === 0) return
      const c = pick(candidates)
      let name
      if (env === 'nether') {
        name = weighted(NETHER_HOSTILE)
        if (name === 'piglin' && Math.random() < 0.5) name = 'zombified_piglin'
      } else if (env === 'end') {
        if (c.below.name !== 'end_stone' || Math.random() > 0.3) return
        name = 'enderman'
      } else {
        const block = c.feet.col.getBlockLight(c.feet.local)
        const sky = c.feet.col.getSkyLight(c.feet.local)
        if (block > 0) return
        if (sky > 0 && !isNight(serv.time)) return
        name = weighted(OVERWORLD_HOSTILE)
        if (name === 'zombie' && c.below.name === 'sand' && sky > 0) name = 'husk'
        if (name === 'skeleton' && /snow|ice/.test(c.below.name) && sky > 0) name = 'stray'
      }
      // packs like vanilla: zombies / skeletons / spiders come in 1-3
      const count = name === 'enderman' || name === 'witch' || name === 'creeper' ? 1 : 1 + Math.floor(Math.random() * 3)
      for (let i = 0; i < count; i++) {
        const ox = x + Math.floor(Math.random() * 5) - 2
        const oz = z + Math.floor(Math.random() * 5) - 2
        const ys = i === 0 ? [c] : h.standable(world, ox, oz, c.y + 2, c.y - 2)
        if (!ys.length) continue
        spawnOne(name, world, i === 0 ? x : ox, ys[0].y, i === 0 ? z : oz)
      }
    }

    const tryPassive = (player, all) => {
      const world = player.world
      if (world !== serv.overworld) return
      if (near(all, player, 64, PASSIVE) >= PASSIVE_CAP) return
      const [x, z] = spot(player)
      const py = Math.floor(player.position.y)
      const candidates = h.standable(world, x, z, py + 24, py - 24).filter(c => c.below.name === 'grass_block' && c.feet.col.getSkyLight(c.feet.local) >= 9)
      if (!candidates.length) return
      const c = candidates[0]
      const name = weighted(PASSIVE_MIX)
      const count = 2 + Math.floor(Math.random() * 3)
      for (let i = 0; i < count; i++) {
        const ox = x + Math.floor(Math.random() * 7) - 3
        const oz = z + Math.floor(Math.random() * 7) - 3
        const ys = h.standable(world, ox, oz, c.y + 2, c.y - 2).filter(s => s.below.name === 'grass_block')
        if (ys.length) spawnOne(name, world, ox, ys[0].y, oz)
      }
    }

    const burn = (all) => {
      if (isNight(serv.time) || serv.time > 23500 || serv.time < 0) return
      for (const mob of all) {
        if (!BURNS.has(mob.name) || mob.world !== serv.overworld || !mob.ai) continue
        const x = Math.floor(mob.position.x); const y = Math.floor(mob.position.y + 1.5); const z = Math.floor(mob.position.z)
        const b = h.blockOf(mob.world, x, y, z)
        const burning = !!b && b.col.getSkyLight(b.local) >= 15 && !mob.inWater && !/water/.test(b.block?.name ?? '')
        if (burning !== !!mob.crafthubBurning) {
          mob.crafthubBurning = burning
          mob._writeOthersNearby('entity_metadata', { entityId: mob.id, metadata: [{ key: 0, type: 'byte', value: burning ? 1 : 0 }] })
        }
        if (!burning) continue
        mob.health -= 1
        if (mob.health <= 0) serv.killMob(mob)
        else mob._writeOthersNearby('entity_status', { entityId: mob.id, entityStatus: 2 })
      }
    }

    // difficulty scales what mobs deal to players (vanilla: easy d/2+1, normal d, hard d*1.5)
    const hurt = serv.hurt
    serv.hurt = (target, damage, opts = {}) => {
      if (target?.type === 'player' && opts.source && opts.source.type === 'mob') {
        const d = serv.difficulty ?? 2
        if (d === 0) return false
        if (d === 1) damage = Math.min(damage, damage / 2 + 1)
        if (d === 3) damage *= 1.5
      }
      return hurt(target, damage, opts)
    }

    // skeletons hold a bow, like vanilla (they always shot arrows, but empty handed). Players who come into range later get
    // the bow with the mob's spawn packets (flying-squid sends mob.equipment)
    const BOW_MOBS = new Set(['skeleton', 'stray', 'bogged'])
    serv.on('mobSpawned', (mob) => {
      if (!BOW_MOBS.has(mob?.name) || !serv.PrismarineItem || !serv.mcData.itemsByName.bow) return
      const bow = new serv.PrismarineItem(serv.mcData.itemsByName.bow.id, 1)
      mob.equipment ??= []
      mob.equipment[0] = bow
      mob.heldItem = bow
      setTimeout(() => {
        if (mob.dead) return
        mob._writeOthersNearby?.('entity_equipment', { entityId: mob.id, equipments: [{ slot: 0, item: serv.PrismarineItem.toNotch(bow) }] })
      }, 0)
    })

    // an archer keeps facing its target, like vanilla: flying-squid's AI turns a skeleton toward where it walks, so one
    // backing away from a player aimed and shot with its back to them. Runs after the AI each tick.
    serv.on('tick', () => {
      if (!serv.faceTowards) return
      for (const mob of Object.values(serv.entities)) {
        if (mob.type !== 'mob' || mob.dead || !mob.ai || !BOW_MOBS.has(mob.name)) continue
        let target
        let best = 16
        for (const p of serv.players) {
          if (p.world !== mob.world || p.health <= 0 || (p.gameMode !== 0 && p.gameMode !== 2)) continue
          const d = p.position.distanceTo(mob.position)
          if (d < best) { best = d; target = p }
        }
        if (target) serv.faceTowards(mob, target.position.x - mob.position.x, target.position.z - mob.position.z)
      }
    })

    // mobs sinking into the ground: flying-squid moves mobs with relative moves and only sends an absolute position
    // (entity_teleport) while a mob is falling or walking. When a client misses or misapplies one move, its copy of the
    // mob stays off by that much for good: a mob at rest on the ground is drawn up to a few blocks inside it.
    // Resend every mob's true position once a second (spread over the ticks) so any error is gone within a second.
    serv.on('tick', (delta, count) => {
      for (const mob of Object.values(serv.entities)) {
        if (mob.type !== 'mob' || mob.dead || !mob.ready || !mob.sendAbsolute || (count + mob.id) % 20 !== 0) continue
        try {
          mob.sendAbsolute()
        } catch {}
      }
    })

    serv.on('tick', (delta, count) => {
      if (count % 20 !== 0) return
      // peaceful: hostile mobs disappear (the ender dragon stays)
      if ((serv.difficulty ?? 2) === 0) {
        for (const mob of mobs()) if (HOSTILE.has(mob.name)) mob.destroy()
      }
      if (serv.gamerules?.doMobSpawning === false) return
      try {
        const all = mobs()
        burn(all)
        if (all.length >= maxEntities) return
        for (const player of serv.players) {
          if (!player.world || player.gameMode === 3) continue
          if ((serv.difficulty ?? 2) > 0) {
            tryHostile(player, all)
            tryHostile(player, all)
          }
          if (count % 200 === 0) tryPassive(player, all)
        }
      } catch (err) {
        serv.warn?.('natural spawning: ' + (err?.stack ?? err))
      }
    })
  }
}

// ------------------------------------------------------------------ villagers & trading

// villager_data professions (1.14+)
const PROFESSIONS = { none: 0, armorer: 1, butcher: 2, cartographer: 3, cleric: 4, farmer: 5, fisherman: 6, fletcher: 7, leatherworker: 8, librarian: 9, mason: 10, nitwit: 11, shepherd: 12, toolsmith: 13, weaponsmith: 14 }
const WORKSTATIONS = { blast_furnace: 'armorer', smoker: 'butcher', cartography_table: 'cartographer', brewing_stand: 'cleric', composter: 'farmer', barrel: 'fisherman', fletching_table: 'fletcher', cauldron: 'leatherworker', lectern: 'librarian', stonecutter: 'mason', loom: 'shepherd', smithing_table: 'toolsmith', grindstone: 'weaponsmith' }
const TRADING_PROFESSIONS = Object.keys(PROFESSIONS).filter(p => p !== 'none' && p !== 'nitwit')

// what each profession sells: [emerald price, item, count]. Taken from the vanilla Java 1.21.4 emerald -> item trades
// (minecraftmaps.com/tools/villager-trades), 3-4 per villager: the most useful ones for armor, tools and beating the game.
// Everyday items keep their vanilla prices with a 5 emerald minimum (cheaper ones come in a bigger bundle, same emeralds
// per item). Diamond gear is the endgame stuff and costs 30-60 emeralds. Nothing from the Nether or the End (no eyes of
// ender, ender pearls, glowstone, quartz ...): those stay something to go and get. Emeralds come from emerald ore in the
// mountains.
const SELLS = {
  armorer: [[5, 'shield'], [9, 'iron_chestplate'], [45, 'diamond_leggings'], [60, 'diamond_chestplate']],
  butcher: [[5, 'cooked_porkchop', 25], [5, 'cooked_chicken', 40]],
  cartographer: [[7, 'map'], [7, 'item_frame'], [8, 'globe_banner_pattern']],
  cleric: [[5, 'redstone', 10], [5, 'lapis_lazuli', 5], [9, 'experience_bottle', 3]],
  farmer: [[5, 'bread', 30], [5, 'pumpkin_pie', 20], [5, 'golden_carrot', 5]],
  fisherman: [[5, 'campfire'], [5, 'cod_bucket'], [6, 'fishing_rod']],
  fletcher: [[5, 'arrow', 64], [5, 'bow'], [7, 'crossbow']],
  leatherworker: [[5, 'leather_leggings'], [6, 'saddle'], [7, 'leather_chestplate']],
  librarian: [[5, 'compass'], [9, 'bookshelf'], [20, 'name_tag']],
  mason: [[5, 'brick', 50], [5, 'chiseled_stone_bricks', 20], [5, 'polished_andesite', 20]],
  shepherd: [[5, 'white_wool', 5], [5, 'shears'], [5, 'white_bed']],
  toolsmith: [[5, 'iron_pickaxe'], [30, 'diamond_axe'], [40, 'diamond_pickaxe']],
  weaponsmith: [[5, 'iron_sword'], [35, 'diamond_sword'], [30, 'diamond_axe']]
}// [input1, input2 | null, output], each [item, count]
const TRADES = Object.fromEntries(Object.entries(SELLS).map(([job, list]) => [job, list.map(([price, item, count = 1]) => [['emerald', price], null, [item, count]])]))
const MAX_USES = 12

const villagers = {
  server (serv) {
    const h = makeWorldHelpers(serv)
    const { mcData } = serv
    const Item = serv.PrismarineItem
    const statesOf = (pred) => {
      const set = new Set()
      for (const b of Object.values(mcData.blocksByName)) {
        if (!pred(b.name)) continue
        for (let s = b.minStateId; s <= b.maxStateId; s++) set.add(s)
      }
      return set
    }
    const BELL = statesOf(n => n === 'bell')
    const POI = statesOf(n => n.endsWith('_bed') || WORKSTATIONS[n] !== undefined)

    const scannedColumns = new Set()
    const villages = new Set()

    /** every block of `states` in a loaded column: [{ x, y, z, name }] (only sections whose palette has one) */
    const findInColumn = (col, cx, cz, states) => {
      const out = []
      col.sections.forEach((sec, i) => {
        if (!sec?.palette || !sec.palette.some(id => states.has(id))) return
        const baseY = col.minY + i * 16
        const local = new Vec3(0, 0, 0)
        for (let y = 0; y < 16; y++) {
          for (let z = 0; z < 16; z++) {
            for (let x = 0; x < 16; x++) {
              local.set(x, baseY + y, z)
              const id = col.getBlockStateId(local)
              if (states.has(id)) out.push({ x: cx * 16 + x, y: baseY + y, z: cz * 16 + z, name: mcData.blocksByStateId[id].name })
            }
          }
        }
      })
      return out
    }

    const exists = (req) => !req || !!mcData.itemsByName[req[0]]
    const makeTrades = (profession) => (TRADES[profession] ?? [])
      .filter(([in1, in2, out]) => exists(in1) && exists(in2) && exists(out))
      .map(([in1, in2, out]) => ({ in1, in2, out, uses: 0 }))

    serv.spawnVillager = (world, pos, profession = pick(TRADING_PROFESSIONS), villagerType = 2) => {
      const id = h.typeId('villager')
      if (id === undefined) return undefined
      const data = { villagerType, villagerProfession: PROFESSIONS[profession] ?? 0, level: 1 }
      const mob = serv.spawnMob(id, world, pos, { yaw: Math.random() * 360, pitch: 0, velocity: new Vec3(0, 0, 0), metadata: [{ key: 18, type: 'villager_data', value: data }] })
      mob.persistent = true
      mob.villager = { profession, data, trades: makeTrades(profession) }
      return mob
    }

    const populate = (world, bell) => {
      // beds and workstations of the village: loaded columns within 3 chunks of the bell
      const pois = []
      const bcx = Math.floor(bell.x / 16); const bcz = Math.floor(bell.z / 16)
      for (let dx = -3; dx <= 3; dx++) {
        for (let dz = -3; dz <= 3; dz++) {
          const col = world.getLoadedColumn(bcx + dx, bcz + dz)
          if (col) pois.push(...findInColumn(col, bcx + dx, bcz + dz, POI))
        }
      }
      const beds = pois.filter(p => p.name.endsWith('_bed')).length / 2
      const jobs = pois.filter(p => WORKSTATIONS[p.name]).map(p => WORKSTATIONS[p.name])
      const count = Math.max(3, Math.min(8, Math.round(beds) || 4, jobs.length + 2))
      const ground = h.blockOf(world, bell.x, bell.y - 2, bell.z)?.block?.name ?? ''
      const type = /sand/.test(ground) ? 0 : /snow/.test(ground) ? 4 : 2
      let spawned = 0
      for (let tries = 0; tries < 40 && spawned < count; tries++) {
        const x = bell.x + Math.floor(Math.random() * 13) - 6
        const z = bell.z + Math.floor(Math.random() * 13) - 6
        const ys = h.standable(world, x, z, bell.y + 4, bell.y - 6)
        if (!ys.length) continue
        const profession = jobs[spawned] ?? pick(TRADING_PROFESSIONS)
        serv.spawnVillager(world, new Vec3(x + 0.5, ys[0].y, z + 0.5), profession, type)
        spawned++
      }
      serv.debug?.(`villagers: ${spawned} at the bell ${bell.x} ${bell.y} ${bell.z}`)
    }

    serv.on('tick', (delta, count) => {
      if (count % 40 !== 0) return
      try {
        const world = serv.overworld
        for (const player of serv.players) {
          if (player.world !== world) continue
          const pcx = Math.floor(player.position.x / 16); const pcz = Math.floor(player.position.z / 16)
          for (let dx = -4; dx <= 4; dx++) {
            for (let dz = -4; dz <= 4; dz++) {
              const key = `${pcx + dx},${pcz + dz}`
              if (scannedColumns.has(key)) continue
              const col = world.getLoadedColumn(pcx + dx, pcz + dz)
              if (!col) continue
              scannedColumns.add(key)
              for (const bell of findInColumn(col, pcx + dx, pcz + dz, BELL)) {
                const vkey = `${bell.x >> 5},${bell.z >> 5}`
                if (villages.has(vkey)) continue
                villages.add(vkey)
                populate(world, bell)
              }
            }
          }
        }
      } catch (err) {
        serv.warn?.('villagers: ' + (err?.stack ?? err))
      }
    })
  },

  player (player, serv) {
    const Item = serv.PrismarineItem
    const { mcData } = serv
    const itemOf = ([name, count]) => {
      const def = mcData.itemsByName[name]
      return def ? new Item(def.id, count) : null
    }
    const notchInput = ([name, count]) => ({ itemId: mcData.itemsByName[name]?.id ?? 1, itemCount: count, addedComponentCount: 0, components: [] })

    let lastInteract = 0

    const openTrading = (villager) => {
      const v = villager.villager
      if (!v.trades.length) {
        villager._writeOthersNearby('entity_status', { entityId: villager.id, entityStatus: 13 }) // angry particles: nitwit / jobless
        return
      }
      // the villager stands still while trading
      const ai = villager.ai
      villager.ai = undefined
      villager.velocity.x = 0
      villager.velocity.z = 0
      serv.faceTowards?.(villager, player.position.x - villager.position.x, player.position.z - villager.position.z, true)

      let selected = -1
      let busy = false
      const LEVELS = ['Novice', 'Apprentice', 'Journeyman', 'Expert', 'Master']
      const name = `${v.profession.charAt(0).toUpperCase() + v.profession.slice(1)} - ${LEVELS[(v.data.level ?? 1) - 1] ?? 'Novice'}`

      const send = (slot, item) => player.writePacket('set_slot', { windowId: player.windowId, stateId: 1, slot, item: Item.toNotch(item ?? null) })
      // every changed slot is sent once, with its final item, after the click / trade selection is done:
      // mineflayer's bot.trade() waits for a set_slot per slot, and a second, older copy of one would answer its next wait too early
      const dirty = new Set()
      let flushQueued = false
      const markDirty = (...slots) => {
        for (const s of slots) dirty.add(s)
        if (flushQueued) return
        flushQueued = true
        setTimeout(() => {
          flushQueued = false
          if (player.customWindow === window) for (const s of dirty) send(s, window.slots[s])
          dirty.clear()
        }, 0)
      }
      const setSlot = (slot, item) => {
        busy = true
        try { window.updateSlot(slot, item) } finally { busy = false }
        if (slot >= window.inventoryStart) player.inventory.updateSlot(slot - window.inventoryStart + player.inventory.inventoryStart, item)
        markDirty(slot)
      }

      const sendTrades = () => {
        player.writePacket('trade_list', {
          windowId: player.windowId,
          trades: v.trades.map(t => ({
            inputItem1: notchInput(t.in1),
            outputItem: Item.toNotch(itemOf(t.out)),
            inputItem2: t.in2 ? notchInput(t.in2) : undefined,
            tradeDisabled: t.uses >= MAX_USES,
            nbTradeUses: t.uses,
            maximumNbTradeUses: MAX_USES,
            xp: 1,
            specialPrice: 0,
            priceMultiplier: 0.05,
            demand: 0
          })),
          villagerLevel: v.data.level,
          experience: 0,
          isRegularVillager: true,
          canRestock: true
        })
      }

      const satisfies = (t) => {
        const a = window.slots[0]; const b = window.slots[1]
        const ok = (slot, req) => slot && slot.name === req[0] && slot.count >= req[1]
        if (t.uses >= MAX_USES) return false
        if (t.in2) return ok(a, t.in1) && ok(b, t.in2)
        return ok(a, t.in1) || ok(b, t.in1)
      }
      const currentTrade = () => {
        if (selected >= 0 && satisfies(v.trades[selected])) return v.trades[selected]
        return v.trades.find(satisfies)
      }
      const refreshResult = () => {
        const t = currentTrade()
        const want = t ? itemOf(t.out) : null
        const have = window.slots[2]
        if (!want && !have) return
        if (want && have && have.name === want.name && have.count === want.count) return
        setSlot(2, want)
      }

      /** puts an item into the player's part of the window (stacks first), what doesn't fit is dropped */
      const giveBack = (item) => {
        if (!item) return
        let left = item.count
        for (const pass of [0, 1]) {
          for (let i = window.inventoryStart; i < window.inventoryEnd && left > 0; i++) {
            const s = window.slots[i]
            if (pass === 0 && s && s.type === item.type && s.count < s.stackSize) {
              const n = Math.min(left, s.stackSize - s.count)
              s.count += n
              left -= n
              setSlot(i, s)
            } else if (pass === 1 && !s) {
              const n = Math.min(left, item.stackSize)
              setSlot(i, new Item(item.type, n, item.metadata, item.nbt))
              left -= n
            }
          }
        }
        if (left > 0) serv.dropItem(player.world, player.position.offset(0, 1, 0), item.name, left)
      }

      /** moves `count` of `name` from the player's inventory into input slot `dest` */
      const fill = (dest, [itemName, count]) => {
        let need = count - (window.slots[dest]?.name === itemName ? window.slots[dest].count : 0)
        for (let i = window.inventoryStart; i < window.inventoryEnd && need > 0; i++) {
          const s = window.slots[i]
          if (!s || s.name !== itemName) continue
          const n = Math.min(need, s.count)
          s.count -= n
          need -= n
          setSlot(i, s.count > 0 ? s : null)
          const d = window.slots[dest]
          if (d) {
            d.count += n
            setSlot(dest, d)
          } else {
            setSlot(dest, new Item(s.type, n, s.metadata))
          }
        }
      }

      const window = player.openCustomWindow({
        inventoryType: 'minecraft:merchant',
        title: name,
        windowSlots: [],
        onSlotClick: (slot, oldItem, newItem) => {
          if (busy) return
          // keep the player's inventory in step (the window's own copy-back sends the old item)
          if (slot >= window.inventoryStart && slot < window.inventoryEnd) {
            player.inventory.updateSlot(slot - window.inventoryStart + player.inventory.inventoryStart, newItem)
            return
          }
          // mineflayer waits for the server's word on the trade slots after a click on them: always send all three
          markDirty(0, 1, 2)
          if (slot === 2) {
            const taken = oldItem && (!newItem || newItem.count < oldItem.count)
            if (!taken) return
            // the result was taken: pay the price
            const t = currentTradeBefore ?? currentTrade()
            currentTradeBefore = undefined
            if (t) {
              const pay = (s, req) => {
                const it = window.slots[s]
                if (!it || it.name !== req[0]) return false
                it.count -= req[1]
                setSlot(s, it.count > 0 ? it : null)
                return true
              }
              if (!pay(0, t.in1)) pay(1, t.in1)
              if (t.in2) pay(1, t.in2)
              t.uses++
              player.setXp?.((player.xp ?? 0) + 1)
              if (t.uses >= MAX_USES) sendTrades()
            }
            refreshResult()
            return
          }
          refreshResult()
        },
        onClose: () => {
          setTimeout(() => {
            busy = true
            for (const s of [0, 1]) {
              const it = window.slots[s]
              window.slots[s] = null
              if (it) giveBackToInventory(it)
            }
            window.slots[2] = null
            if (window.selectedItem) {
              giveBackToInventory(window.selectedItem)
              window.selectedItem = null
            }
            busy = false
            // the items of the window's player part are the inventory's: send the inventory once more
            player.writePacket('window_items', { windowId: 0, stateId: 1, items: player.inventory.slots.map(i => Item.toNotch(i)), carriedItem: { present: false } })
          }, 0)
          if (!villager.dead && villager.ai === undefined) villager.ai = ai
          player._client.removeListener('select_trade', onSelect)
        }
      })
      // remember which trade a result belongs to before the inputs change
      let currentTradeBefore
      const origAccept = window.acceptClick.bind(window)
      window.acceptClick = (click, gameMode) => {
        if (click.slot === 2) currentTradeBefore = currentTrade()
        return origAccept(click, gameMode)
      }

      const giveBackToInventory = (item) => {
        let left = item.count
        const inv = player.inventory
        for (const pass of [0, 1]) {
          for (let i = inv.inventoryStart; i < inv.inventoryEnd && left > 0; i++) {
            const s = inv.slots[i]
            if (pass === 0 && s && s.type === item.type && s.count < s.stackSize) {
              const n = Math.min(left, s.stackSize - s.count)
              s.count += n
              left -= n
            } else if (pass === 1 && !s) {
              const n = Math.min(left, item.stackSize)
              inv.slots[i] = new Item(item.type, n, item.metadata, item.nbt)
              left -= n
            }
          }
        }
        if (left > 0) serv.dropItem(player.world, player.position.offset(0, 1, 0), item.name, left)
      }

      const onSelect = ({ slot }) => {
        if (player.customWindow !== window) return
        const t = v.trades[slot]
        if (!t) return
        selected = slot
        // like vanilla: what is in the inputs goes back, then the price is taken from the inventory
        for (const s of [0, 1]) {
          const it = window.slots[s]
          if (it && !(s === 0 && it.name === t.in1[0]) && !(s === 1 && t.in2 && it.name === t.in2[0])) {
            setSlot(s, null)
            giveBack(it)
          }
        }
        // like vanilla: up to a full stack of the price goes in, so the result can be taken again and again
        const stack = (req) => [req[0], Math.max(req[1], serv.mcData.itemsByName[req[0]]?.stackSize ?? 64)]
        fill(0, stack(t.in1))
        if (t.in2) fill(1, stack(t.in2))
        refreshResult()
        // mineflayer's bot.trade waits for a set_slot of every slot it uses
        markDirty(0, 1, 2)
      }
      player._client.on('select_trade', onSelect)
      sendTrades()
    }

    player._client.on('use_entity', ({ target, mouse }) => {
      if (mouse === 1) return // attack
      const entity = serv.entities[target]
      if (!entity?.villager || entity.dead) return
      if (Date.now() - lastInteract < 400 || player.customWindow) return
      lastInteract = Date.now()
      if (entity.position.distanceTo(player.position) > 6) return
      try {
        openTrading(entity)
      } catch (err) {
        serv.warn?.('trading: ' + (err?.stack ?? err))
      }
    })
  }
}

// ------------------------------------------------------------------ portals: can't be broken, right clicks resynced

// blocks a player can never replace or break (frames only outside creative, like vanilla)
const PORTAL_BLOCKS = new Set(['nether_portal', 'end_portal', 'end_gateway'])
const SURVIVAL_UNBREAKABLE = new Set(['end_portal_frame', 'bedrock'])

const portals = {
  server (serv) {
    const h = makeWorldHelpers(serv)
    const allowed = serv.isBlockAllowed
    // flying-squid asks this before a player places (`placeBlock`) or digs / changes (`updateWorld`) a block
    serv.isBlockAllowed = (pos, id, ctx = {}) => {
      const player = ctx.player
      if (player?.world && (ctx.type === 'placeBlock' || ctx.type === 'updateWorld')) {
        const existing = h.blockOf(player.world, pos.x, pos.y, pos.z)?.block
        const protectedBlock = existing && (PORTAL_BLOCKS.has(existing.name) || (SURVIVAL_UNBREAKABLE.has(existing.name) && player.gameMode !== 1))
        // placing into the portal or breaking it: refused, and the player's client gets the real block back
        if (protectedBlock && (ctx.type === 'placeBlock' || !id || h.isFree(serv.mcData.blocksByStateId[id]) || serv.mcData.blocksByStateId[id]?.name !== existing.name)) {
          setTimeout(() => player.world.getBlock(pos).then(b => player._client.write('block_change', { location: pos, type: b.stateId })).catch(() => {}), 0)
          return false
        }
      }
      return allowed ? allowed(pos, id, ctx) : true
    }

    // flying-squid builds the nether side of a portal at the first open spot from y 70 upwards, and over most of the nether
    // that is on top of the bedrock roof (y 128): the player came out above the nether. Such a portal is moved down
    // into the nether (an open spot with ground below, under the roof, or carved into the netherrack), together with
    // whoever stands in it; flying-squid keeps using the moved one for later trips.
    const ROOF_Y = 123
    const air = 0
    const nether = () => serv.netherworld
    const typeAt = (world, x, y, z) => h.blockOf(world, x, y, z)?.block
    const openAt = (world, x, y, z) => {
      const below = typeAt(world, x, y - 1, z)
      if (!below || below.boundingBox !== 'block' || /lava|fire|magma/.test(below.name)) return false
      for (let dy = 0; dy < 4; dy++) if (typeAt(world, x, y + dy, z)?.name !== 'air') return false
      return true
    }
    const standY = (world, x, z) => {
      for (let y = 32; y <= ROOF_Y - 5; y++) if (openAt(world, x, y, z) && openAt(world, x + 1, y, z)) return y
      return 70
    }
    const buildPortal = async (world, x, y, z) => {
      const obsidian = mcData.blocksByName.obsidian.defaultState
      const portal = mcData.blocksByName.nether_portal.minStateId // axis x
      const p = { bottom: [], left: [], right: [], top: [], air: [] }
      for (let dx = -1; dx <= 2; dx++) for (let dz = -1; dz <= 1; dz++) for (let dy = -1; dy <= 4; dy++) {
        const pos = new Vec3(x + dx, y + dy, z + dz)
        const frame = dz === 0 && (dx === -1 || dx === 2 || dy === -1 || dy === 3)
        if (dy === -1 && dz !== 0) await serv.setBlock(world, pos, obsidian) // a floor to step out on
        else if (frame && dy <= 3) {
          await serv.setBlock(world, pos, obsidian)
          if (dy === -1 && dx >= 0 && dx <= 1) p.bottom.push(pos)
          else if (dy === 3 && dx >= 0 && dx <= 1) p.top.push(pos)
          else if (dx === -1 && dy >= 0 && dy <= 2) p.left.push(pos)
          else if (dx === 2 && dy >= 0 && dy <= 2) p.right.push(pos)
        } else if (dz === 0 && dx >= 0 && dx <= 1 && dy >= 0 && dy <= 2) {
          await serv.setBlock(world, pos, portal)
          p.air.push(pos)
        } else await serv.setBlock(world, pos, air)
      }
      return p
    }
    const { mcData } = serv
    let fixing = false
    const fixRoofPortals = async () => {
      const world = nether()
      if (fixing || !world?.portals?.length) return
      const bad = world.portals.find(p => p.air?.length && Math.min(...p.air.map(a => a.y)) >= ROOF_Y)
      if (!bad) return
      fixing = true
      try {
        const x = Math.min(...bad.air.map(a => a.x))
        const z = bad.air[0].z
        const oldY = Math.min(...bad.air.map(a => a.y))
        // the chunks below have to be there to look for a spot
        await world.getColumn(x >> 4, z >> 4)
        await world.getColumn((x + 1) >> 4, z >> 4)
        const y = standY(world, x, z)
        // the old portal on the roof goes away (the roof stays bedrock)
        for (const pos of [...bad.air, ...bad.left, ...bad.right, ...bad.top]) await serv.setBlock(world, new Vec3(pos.x, pos.y, pos.z), air)
        for (const pos of bad.bottom) if (pos.y >= ROOF_Y + 4) await serv.setBlock(world, new Vec3(pos.x, pos.y, pos.z), air)
        const fixed = await buildPortal(world, x, y, z)
        world.portals.splice(world.portals.indexOf(bad), 1, fixed)
        await serv.savePortals?.()
        for (const player of serv.players) {
          if (player.world !== world) continue
          const pos = player.position
          if (pos && pos.y >= ROOF_Y && Math.abs(pos.x - (x + 1)) < 6 && Math.abs(pos.z - z) < 6 && Math.abs(pos.y - oldY) < 6) {
            player.teleport(new Vec3(x + 1, y, z + 1.5))
          }
        }
      } catch (err) {
        serv.warn?.('nether portal fix: ' + (err?.stack ?? err))
      } finally {
        fixing = false
      }
    }
    serv.on('tick', (delta, count) => {
      if (count % 10 === 0) fixRoofPortals()
    })
  },

  player (player, serv) {
    // flying-squid's `/gamemode survival` sets the game mode to NaN (`{survival: 0}[mode] || parseInt(mode)`): the server then
    // treated the player as in no mode at all, so placed blocks and used items were never taken out of the inventory.
    // Every game mode set is normalized, and a broken one saved with the player is repaired when they join.
    const MODES = { survival: 0, creative: 1, adventure: 2, spectator: 3 }
    const normalMode = (mode) => {
      if (typeof mode === 'string') mode = MODES[mode.toLowerCase()] ?? parseInt(mode, 10)
      return Number.isInteger(mode) && mode >= 0 && mode <= 3 ? mode : 0
    }
    const setGameMode = player.setGameMode
    if (typeof setGameMode === 'function') player.setGameMode = (mode, ...rest) => setGameMode.call(player, normalMode(mode), ...rest)
    player.once('spawned', () => {
      if (normalMode(player.gameMode) !== player.gameMode) player.setGameMode(normalMode(player.gameMode))
    })

    const h = makeWorldHelpers(serv)
    const DIRS = [[0, -1, 0], [0, 1, 0], [0, 0, -1], [0, 0, 1], [-1, 0, 0], [1, 0, 0]]
    const stateAt = (x, y, z) => {
      const b = h.blockOf(player.world, x, y, z)
      return b ? b.col.getBlockStateId(b.local) : undefined
    }
    // the client shows the block it guesses a right click places (for an item that is no block, the item's id read as a block
    // state: an eye of ender became a note block on the end portal frame) until the server answers: always answer with the
    // real blocks of the clicked and the neighbour position, and acknowledge the click's sequence number
    player._client.on('block_place', ({ location, direction, sequence }) => {
      const held = player.inventory.slots[36 + player.heldItemSlot]
      const frameBefore = held?.name === 'ender_eye' ? h.blockOf(player.world, location.x, location.y, location.z)?.block : undefined
      const eyeBefore = frameBefore?.name === 'end_portal_frame' ? stateAt(location.x, location.y, location.z) : undefined
      // a block placed into a spot that is taken (or refused) still cost the item: remember the stack to give it back
      const d0 = DIRS[direction] ?? [0, 0, 0]
      const heldSlot = 36 + player.heldItemSlot
      const isBlockItem = held && held.name !== 'ender_eye' && !!serv.mcData.blocksByName[held.name] && player.gameMode !== 1
      const placeBefore = isBlockItem ? { name: held.name, count: held.count, clicked: stateAt(location.x, location.y, location.z), target: stateAt(location.x + d0[0], location.y + d0[1], location.z + d0[2]) } : undefined
      setTimeout(() => {
        try {
          const d = DIRS[direction] ?? [0, 0, 0]
          if (placeBefore && placeBefore.clicked === stateAt(location.x, location.y, location.z) &&
            placeBefore.target === stateAt(location.x + d[0], location.y + d[1], location.z + d[2])) {
            const now = player.inventory.slots[heldSlot]
            const nowCount = now?.name === placeBefore.name ? now.count : now ? undefined : 0
            if (nowCount === placeBefore.count - 1) {
              if (now) {
                now.count = placeBefore.count
                player.inventory.updateSlot(heldSlot, now)
              } else {
                held.count = placeBefore.count
                player.inventory.updateSlot(heldSlot, held)
              }
            }
          }
          for (const [x, y, z] of [[location.x, location.y, location.z], [location.x + d[0], location.y + d[1], location.z + d[2]]]) {
            const state = stateAt(x, y, z)
            if (state !== undefined) player._client.write('block_change', { location: { x, y, z }, type: state })
          }
          if (sequence !== undefined) player._client.write('acknowledge_player_digging', { sequenceId: sequence })
          // an eye went into the frame: it's used up outside creative
          if (eyeBefore !== undefined && stateAt(location.x, location.y, location.z) !== eyeBefore && player.gameMode !== 1) {
            const slot = 36 + player.heldItemSlot
            const it = player.inventory.slots[slot]
            if (it?.name === 'ender_eye') {
              it.count--
              player.inventory.updateSlot(slot, it.count > 0 ? it : null)
            }
          }
        } catch (err) {
          serv.warn?.('block_place resync: ' + (err?.stack ?? err))
        }
      }, 60)
    })
  }
}

// ------------------------------------------------------------------ beds: both halves

// flying-squid placed only the foot of a bed (facing the wrong way). Like vanilla the foot goes where the player clicks,
// the head one block further in the direction the player looks; there has to be room for it. Breaking either half
// removes the other one (only the broken half drops the bed).
// yaw 0 = south, 90 = west, 180 = north, 270 = east
const BED_FACINGS = [['south', 0, 1], ['west', -1, 0], ['north', 0, -1], ['east', 1, 0]]

const beds = {
  server (serv) {
    const h = makeWorldHelpers(serv)
    const { mcData } = serv
    const isBed = (b) => !!b && b.name.endsWith('_bed')
    // state ids: facing (north south west east) x occupied (true false) x part (head foot)
    const bedState = (bed, facing, part) => bed.minStateId + ['north', 'south', 'west', 'east'].indexOf(facing) * 4 + 2 + (part === 'head' ? 0 : 1)
    const propsOf = (b, stateId) => {
      const i = stateId - b.minStateId
      return { facing: ['north', 'south', 'west', 'east'][i >> 2], part: i & 1 ? 'foot' : 'head' }
    }
    const resync = (player, pos) => setTimeout(() => player.world.getBlock(pos).then(b => player._client.write('block_change', { location: pos, type: b.stateId })).catch(() => {}), 0)
    const allowed = serv.isBlockAllowed
    serv.isBlockAllowed = (pos, id, ctx = {}) => {
      const player = ctx.player
      const ok = allowed ? allowed(pos, id, ctx) : true
      if (!ok || !player?.world) return ok
      // placing passes the block id, other changes the state id
      const placed = id ? (ctx.type === 'placeBlock' ? mcData.blocks[id] : mcData.blocksByStateId[id]) : undefined
      if (ctx.type === 'placeBlock' && isBed(placed)) {
        // the yaw the player's client last sent (degrees); flying-squid's player.yaw is in 1/256 turns and a move behind
        const yaw = ((player.lookYaw ?? (player.yaw ?? 0) * 360 / 256) % 360 + 360) % 360
        const [facing, dx, dz] = BED_FACINGS[Math.floor(yaw / 90 + 0.5) & 3]
        const head = { x: pos.x + dx, y: pos.y, z: pos.z + dz }
        const there = h.blockOf(player.world, head.x, head.y, head.z)?.block
        if (!there || !(h.isFree(there) || there.name === 'snow')) {
          // no room for the head: no bed, the client gets the real blocks back
          resync(player, pos)
          resync(player, head)
          return false
        }
        // after flying-squid has put its foot down: the right facing, and the head
        setTimeout(() => {
          serv.setBlock(player.world, new Vec3(pos.x, pos.y, pos.z), bedState(placed, facing, 'foot')).catch(() => {})
          serv.setBlock(player.world, new Vec3(head.x, head.y, head.z), bedState(placed, facing, 'head')).catch(() => {})
        }, 30)
        return ok
      }
      if (ctx.type === 'updateWorld' && (!placed || !isBed(placed))) {
        const b = h.blockOf(player.world, pos.x, pos.y, pos.z)
        if (isBed(b?.block)) {
          const { facing, part } = propsOf(b.block, b.col.getBlockStateId(b.local))
          const [, dx, dz] = BED_FACINGS.find(f => f[0] === facing)
          const s = part === 'foot' ? 1 : -1
          const other = new Vec3(pos.x + dx * s, pos.y, pos.z + dz * s)
          const ob = h.blockOf(player.world, other.x, other.y, other.z)?.block
          if (ob?.name === b.block.name) setTimeout(() => serv.setBlock(player.world, other, 0).catch(() => {}), 0)
        }
      }
      return ok
    }
  },

  player (player) {
    const track = (packet) => { if (typeof packet.yaw === 'number') player.lookYaw = packet.yaw }
    player._client.on('look', track)
    player._client.on('position_look', track)
  }
}

export { naturalSpawning, villagers, portals, beds }
