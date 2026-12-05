import { saveServer } from './flyingSquidUtils'
import { options } from './optionsStorage'
import { isLeavingIntentionally } from './leavePrompt'

window.addEventListener('unload', (e) => {
  if (!window.justReloaded) {
    sessionStorage.justReloaded = false
  }
  void saveServer()
})

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') void saveServer()
})
document.addEventListener('blur', () => {
  void saveServer()
})

window.addEventListener('beforeunload', (event) => {
  if (!window.justReloaded) {
    sessionStorage.justReloaded = false
  }

  // automated browsers (chrome devtools / puppeteer / playwright set navigator.webdriver) must be able to reload without a dialog
  if (navigator.webdriver) return

  // CraftHub: always ask before the tab is closed or left (menus included, not only while playing),
  // but not when the game reloads the page itself (leaving a world, reconnecting...), see leavePrompt.ts
  if (isLeavingIntentionally()) return
  if (sessionStorage.lastReload && !options.preventDevReloadWhilePlaying) return
  if (!options.closeConfirmation) return

  // For major browsers doning only this is enough
  event.preventDefault()

  // Display a confirmation prompt (browsers show their own "Leave site?" wording, custom text is ignored)
  event.returnValue = '' // Required for some browsers
  return 'Are you sure you want to leave?'
})

window.addEventListener('contextmenu', (e) => {
  const ALLOW_TAGS = ['INPUT', 'TEXTAREA', 'A']
  // allow if target is in ALLOW_TAGS or has selection text
  if (ALLOW_TAGS.includes((e.target as HTMLElement)?.tagName) || window.getSelection()?.toString()) {
    return
  }
  e.preventDefault()
})
