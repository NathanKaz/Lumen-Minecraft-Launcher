/**
 * Environment settings are stored as `KEY=VALUE` text so they stay editable in
 * a plain text field. Only lines with a valid variable name are passed to a
 * process; the rest are reported to the user and ignored.
 */
const ENV_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/

function parse(input?: string): { variables: Record<string, string>; invalid: string[] } {
  const variables: Record<string, string> = {}
  const invalid: string[] = []
  if (!input) return { variables, invalid }
  for (const line of input.split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const separator = trimmed.indexOf('=')
    const key = separator === -1 ? '' : trimmed.slice(0, separator).trim()
    if (separator === -1 || !ENV_NAME.test(key)) {
      invalid.push(line)
      continue
    }
    // Later definitions win, just like in a shell environment file.
    variables[key] = trimmed.slice(separator + 1).trim()
  }
  return { variables, invalid }
}

export function parseEnvVars(input?: string): Record<string, string> {
  return parse(input).variables
}

export function invalidEnvVarLines(input?: string): string[] {
  return parse(input).invalid
}

/** Merges sources left to right: the last source wins for duplicate keys. */
export function mergeEnvVars(...sources: Array<string | undefined>): Record<string, string> {
  const result: Record<string, string> = {}
  for (const source of sources) Object.assign(result, parseEnvVars(source))
  return result
}
