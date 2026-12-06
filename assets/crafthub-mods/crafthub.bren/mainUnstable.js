/*
 * Bren for CraftHub: the client side (reload key and recoil).
 * A port of "Bren" by SniffVillage (https://github.com/SniffVillage/Bren), MIT License; see LICENSE-Bren.txt.
 * The guns themselves live in serverPlugin.js, which runs in worlds created with this mod selected under "Use Mods".
 */

export default () => {
  const attachedBots = new WeakSet()

  const attach = () => {
    const bot = globalThis.bot
    if (!bot?._client || attachedBots.has(bot)) return
    attachedBots.add(bot)
    bot._client.on('custom_payload', (packet) => {
      if (packet?.channel !== 'bren:recoil' || !bot.entity) return
      let amount = 10
      try {
        amount = packet.data.readFloatBE(0)
      } catch {}
      // Bren kicks the camera up by the gun's recoil, with a little sideways wobble
      const up = amount * 0.15 * Math.PI / 180
      const side = (Math.random() - 0.5) * amount * 0.08 * Math.PI / 180
      const pitch = Math.min(Math.PI / 2, bot.entity.pitch + up)
      void bot.look(bot.entity.yaw + side, pitch, true)
    })
  }

  globalThis.customEvents?.on('mineflayerBotCreated', () => setTimeout(attach))
  attach()

  document.addEventListener('keydown', (e) => {
    if (e.code !== 'KeyR' || e.repeat || e.ctrlKey || e.altKey || e.metaKey) return
    // only while playing (the pointer is locked to the game), not while typing in chat or menus
    if (!document.pointerLockElement) return
    const bot = globalThis.bot
    const NodeBuffer = globalThis.Buffer
    if (!bot?._client || !NodeBuffer) return
    try {
      bot._client.write('custom_payload', { channel: 'bren:reload', data: NodeBuffer.alloc(0) })
    } catch (err) {
      console.warn('[bren] could not send reload', err)
    }
  })
}
