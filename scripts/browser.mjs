import { chromium } from 'playwright-core'

/**
 * Launches a system Chrome/Edge via playwright-core (no browser download).
 * Returns null when no channel is available.
 */
export async function launchSystemBrowser() {
  for (const channel of ['chrome', 'msedge']) {
    try {
      return await chromium.launch({ channel })
    } catch {
      // Channel unavailable — try the next one.
    }
  }
  return null
}
