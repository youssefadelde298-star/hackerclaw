// Browser MCP is opt-in per session via --browser and never persisted.
// Extracted from the CLI so the filtering is unit-testable.

import type { MCPServerConfig } from '../config/config.js';

/** Names treated as "the Browser MCP server" — stripped unless --browser. */
// 'browsermcp' is the name used in Browser MCP's own setup docs; include it so a
// hand-copied entry can't auto-start every launch or run alongside --browser.
export const BROWSER_MCP_NAMES: ReadonlySet<string> = new Set([
  'browser',
  'browser-mcp',
  'browsermcp',
]);

/** Pinned package spec. Pinned (not @latest) so a compromised or breaking
 *  release can't silently run on the next launch. Bump deliberately. */
export const BROWSER_MCP_PACKAGE = '@browsermcp/mcp@2.5.0';

/** First run of `npx -y` downloads the package (~25s measured), which exceeds
 *  the default 15s MCP handshake. Applied to the browser server only. Kept at
 *  60s because the MCP SDK's own default request timeout also caps the
 *  initialize request at 60s - a larger value here would have no effect. */
export const BROWSER_MCP_HANDSHAKE_TIMEOUT_MS = 60_000;

/** True when `name` refers to the Browser MCP server. */
export function isBrowserMcpName(name: string): boolean {
  return BROWSER_MCP_NAMES.has(name);
}

/** Actionable hint printed when the browser server fails to start. */
export function browserMcpFailureHint(logPath: string): string {
  const lines = [
    '  hint: Browser MCP did not start. Common causes:',
    '    - another app (Claude Desktop, Cursor, VS Code) runs an older Browser MCP that',
    '      holds the extension port - close it, or update it to the same version, and retry',
    '    - first-run download of the package was slow or blocked (check network / npm proxy)',
    '    - Node.js/npx not on PATH',
  ];
  if (logPath) lines.push(`    details: ${logPath}`);
  return lines.join('\n');
}

/** The server definition injected for the session when --browser is passed. */
export const BROWSER_MCP_SERVER: MCPServerConfig = {
  name: 'browser',
  command: 'npx',
  args: ['-y', BROWSER_MCP_PACKAGE],
};

/**
 * The MCP SDK starts servers with only a small allow-list of env vars (PATH,
 * HOME/APPDATA, ...). That drops proxy and npm settings, so behind a proxy
 * `npx -y` hangs until the handshake times out. Forward just those - never
 * the full env, which would hand API keys to a third-party process.
 */
// Proxy + TLS-trust settings (a TLS-inspecting corporate proxy needs its CA
// passed through NODE_EXTRA_CA_CERTS / SSL_CERT_FILE / NODE_OPTIONS
// --use-system-ca) and npm's own config.
const FORWARDED_ENV =
  /^(https?_proxy|no_proxy|all_proxy|npm_config_\w+|node_extra_ca_certs|node_options|ssl_cert_file|ssl_cert_dir)$/i;

export function browserMcpEnv(
  env: Readonly<Record<string, string | undefined>>,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(env)) {
    if (v !== undefined && v !== '' && FORWARDED_ENV.test(k)) out[k] = v;
  }
  return out;
}

/**
 * Build the MCP server list to spawn for this session. Any browser-named
 * entry from config is dropped (so an older build's persisted entry can't
 * auto-start); the browser server is appended only when `browserEnabled`.
 * Pure — never mutates its input, never persisted.
 */
export function sessionMcpServers(
  configured: readonly MCPServerConfig[],
  browserEnabled: boolean,
  env: Readonly<Record<string, string | undefined>> = process.env,
): MCPServerConfig[] {
  const base = configured.filter((s) => !isBrowserMcpName(s.name));
  if (!browserEnabled) return base;
  const fwd = browserMcpEnv(env);
  const browser: MCPServerConfig = Object.keys(fwd).length
    ? { ...BROWSER_MCP_SERVER, env: fwd }
    : BROWSER_MCP_SERVER;
  return [...base, browser];
}
