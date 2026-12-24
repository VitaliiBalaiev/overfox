import { execFile } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Settings } from '../shared/types'

/** Reads a value from the Windows registry using reg.exe (no native modules needed). */
function regQuery(key: string, value: string): Promise<string | null> {
  return new Promise((resolve) => {
    execFile('reg', ['query', key, '/v', value], { windowsHide: true }, (err, stdout) => {
      if (err) return resolve(null)
      const m = stdout.match(new RegExp(`${value}\\s+REG_\\w+\\s+(.+)`))
      resolve(m ? m[1].trim() : null)
    })
  })
}

/** Account id of the user signed in to Steam, so we know who "me" is before Dota starts. */
export async function findSteamAccountId(): Promise<number | null> {
  const id = Number(await regQuery('HKCU\\Software\\Valve\\Steam\\ActiveProcess', 'ActiveUser')) // "0x3bbf..."
  return id > 0 ? id : null
}

function findSteamDir(): Promise<string | null> {
  return regQuery('HKCU\\Software\\Valve\\Steam', 'SteamPath').then(
    (dir) => dir ?? regQuery('HKLM\\SOFTWARE\\WOW6432Node\\Valve\\Steam', 'InstallPath')
  )
}

let steamDir: Promise<string | null> | null = null

/** Is Dota set to exclusive fullscreen? Reads the video settings of the Steam account that played last. */
export async function isExclusiveFullscreen(): Promise<boolean | null> {
  const steam = await (steamDir ??= findSteamDir())
  if (!steam) return null
  try {
    const root = join(steam, 'userdata')
    const files = readdirSync(root)
      .map((id) => join(root, id, '570', 'local', 'cfg', 'video.txt'))
      .filter((f) => existsSync(f))
      .map((f) => ({ f, at: statSync(f).mtimeMs }))
      .sort((a, b) => b.at - a.at)
    if (files.length === 0) return null
    const text = readFileSync(files[0].f, 'utf8')
    const on = (name: string): boolean => new RegExp(`"setting\\.${name}"\\s+"1"`).test(text)
    return on('fullscreen') && !on('coop_fullscreen')
  } catch {
    return null
  }
}

/** Finds `<library>/steamapps/common/dota 2 beta/game/dota`. Touches nothing, only reads. */
export async function findDotaDir(): Promise<string | null> {
  const candidates: string[] = []
  const steamPath = await findSteamDir()

  if (steamPath) {
    candidates.push(steamPath)
    try {
      const vdf = readFileSync(join(steamPath, 'steamapps', 'libraryfolders.vdf'), 'utf8')
      for (const m of vdf.matchAll(/"path"\s+"([^"]+)"/g)) candidates.push(m[1].replace(/\\\\/g, '\\'))
    } catch {
      /* no library file */
    }
  }
  candidates.push('C:\\Program Files (x86)\\Steam', 'C:\\Program Files\\Steam')

  for (const lib of candidates) {
    const dir = join(lib, 'steamapps', 'common', 'dota 2 beta', 'game', 'dota')
    if (existsSync(dir)) return dir
  }
  return null
}

export function gsiConfigPath(dotaDir: string): string {
  return join(dotaDir, 'cfg', 'gamestate_integration', 'gamestate_integration_overfox.cfg')
}

/**
 * Writes the official Valve Game State Integration config file.
 * This is a plain text config that Dota reads on launch — the game itself is not modified.
 */
export function installGsiConfig(dotaDir: string, settings: Settings): void {
  const dir = join(dotaDir, 'cfg', 'gamestate_integration')
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true })
  const cfg = `"Overfox"
{
  "uri"           "http://127.0.0.1:${settings.gsiPort}/"
  "timeout"       "5.0"
  "buffer"        "0.1"
  "throttle"      "0.5"
  "heartbeat"     "30.0"
  "auth"
  {
    "token"       "${settings.gsiToken}"
  }
  "data"
  {
    "provider"    "1"
    "map"         "1"
    "player"      "1"
    "hero"        "1"
    "draft"       "1"
  }
}
`
  writeFileSync(gsiConfigPath(dotaDir), cfg)
}

export function isGsiInstalled(dotaDir: string, settings: Settings): boolean {
  try {
    const text = readFileSync(gsiConfigPath(dotaDir), 'utf8')
    return text.includes(settings.gsiToken) && text.includes(`:${settings.gsiPort}/`)
  } catch {
    return false
  }
}
