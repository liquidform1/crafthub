// CraftHub: villager trading for windows the server opens (right click on a villager).
// mineflayer only parses `trade_list` inside bot.openVillager(), so a merchant window the server opened has no
// trades: parse the packet like mineflayer does and give the window `trades` + `trade()`, which the inventory UI uses.
import PItem from 'prismarine-item'

customEvents.on('mineflayerBotCreated', () => {
  const Item = PItem(bot.version) as any
  const fromNotch = (item) => Item.fromNotch(item ?? { blockId: -1 })

  bot._client.on('trade_list', (packet) => {
    const apply = () => {
      const win = bot.currentWindow as any
      if (!win || win.id !== packet.windowId) return false
      win.trades = packet.trades.map((trade) => {
        trade.inputs = [trade.inputItem1 = fromNotch(trade.inputItem1)]
        if (trade.inputItem2?.itemCount != null) trade.inputs.push(trade.inputItem2 = fromNotch(trade.inputItem2))
        else trade.inputItem2 = null
        trade.hasItem2 = !!(trade.inputItem2?.type && trade.inputItem2.count)
        trade.outputs = [trade.outputItem = fromNotch(trade.outputItem)]
        if (trade.demand !== undefined && trade.specialPrice !== undefined) {
          const demandDiff = Math.max(0, Math.floor(trade.inputItem1.count * trade.demand * trade.priceMultiplier))
          trade.realPrice = Math.min(Math.max(trade.inputItem1.count + trade.specialPrice + demandDiff, 1), trade.inputItem1.stackSize)
        } else {
          trade.realPrice = trade.inputItem1.count
        }
        return trade
      })
      win.selectedTrade ??= null
      win.trade ??= async (index: number, count?: number) => (bot as any).trade(win, index, count)
      // clicking a trade in the list: the server moves its price into the input slots and shows the result in the big slot,
      // a click on the result completes the trade (like vanilla)
      win.selectTrade ??= (index: number) => {
        win.selectedTrade = win.trades[index] ?? null
        bot._client.write('select_trade', { slot: index })
      }
      // let the inventory UI rebuild its state with the trades
      win.emit('updateSlot', 0, win.slots[0], win.slots[0])
      return true
    }
    // trade_list follows open_window: the window may not be bot.currentWindow yet
    if (!apply()) bot.once('windowOpen', () => apply())
  })
})
