// The "Leave site?" prompt (see globalDomListeners.ts) is for the player closing the tab.
// The game itself reloads or navigates the page in places (leaving a world, reconnecting, updates):
// those call allowLeave() / reloadPage() first so the prompt is skipped.

let leaving = false

export const isLeavingIntentionally = () => leaving

export const allowLeave = () => {
  leaving = true
  // if the navigation does not happen (e.g. a mailto: link), ask again on a later close
  setTimeout(() => {
    leaving = false
  }, 2000)
}

export const reloadPage = () => {
  allowLeave()
  location.reload()
}
