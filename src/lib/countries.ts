const regionNames = new Intl.DisplayNames(undefined, { type: 'region' })

/** Display name for a 2-letter ISO code ("US" → "United States"), or undefined if unknown. */
export function countryName(code: string): string | undefined {
  if (!/^[A-Z]{2}$/.test(code)) return undefined
  try {
    const name = regionNames.of(code)
    return name && name !== code ? name : undefined
  } catch {
    return undefined
  }
}

/** Flag emoji for a 2-letter ISO code, built from regional-indicator symbols. */
export function flag(code: string): string {
  return /^[A-Z]{2}$/.test(code)
    ? String.fromCodePoint(...[...code].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65))
    : ''
}
