// Browser MCP session-only behavior: never auto-enabled, only present
// when --browser is passed, stale persisted entries stripped.

import { describe, expect, it } from 'vitest';
import type { MCPServerConfig } from '../config/config.js';
import {
  BROWSER_MCP_HANDSHAKE_TIMEOUT_MS,
  BROWSER_MCP_PACKAGE,
  browserMcpEnv,
  browserMcpFailureHint,
  isBrowserMcpName,
  sessionMcpServers,
} from './mcpServers.js';

const other: MCPServerConfig = { name: 'other', command: 'foo', args: [] };
const staleBrowser: MCPServerConfig = { name: 'browser', command: 'npx', args: ['old'] };

describe('sessionMcpServers', () => {
  it('adds no browser server when the flag is off', () => {
    expect(sessionMcpServers([], false)).toEqual([]);
    expect(sessionMcpServers([other], false)).toEqual([other]);
  });

  it('appends exactly one browser server when the flag is on', () => {
    const out = sessionMcpServers([], true, {});
    expect(out).toHaveLength(1);
    expect(out[0]?.name).toBe('browser');
    expect(out[0]?.command).toBe('npx');
  });

  it('strips a stale persisted browser entry when the flag is off', () => {
    expect(sessionMcpServers([other, staleBrowser], false)).toEqual([other]);
  });

  it('replaces a stale browser entry (no duplicate) when the flag is on', () => {
    const out = sessionMcpServers([other, staleBrowser], true, {});
    expect(out.filter((s) => s.name === 'browser')).toHaveLength(1);
    expect(out[0]).toEqual(other);
    expect(out.at(-1)?.args).toEqual(['-y', BROWSER_MCP_PACKAGE]);
  });

  it('does not mutate its input', () => {
    const input: MCPServerConfig[] = [other];
    sessionMcpServers(input, true, {});
    expect(input).toEqual([other]);
  });

  it('treats the browsermcp name (Browser MCP docs default) as the browser server', () => {
    const docsEntry: MCPServerConfig = {
      name: 'browsermcp',
      command: 'cmd',
      args: ['/c', 'npx', '@browsermcp/mcp@latest'],
    };
    expect(isBrowserMcpName('browsermcp')).toBe(true);
    expect(sessionMcpServers([other, docsEntry], false)).toEqual([other]);
    const on = sessionMcpServers([other, docsEntry], true, {});
    expect(on.filter((s) => isBrowserMcpName(s.name))).toHaveLength(1);
    expect(on.at(-1)?.name).toBe('browser');
  });

  it('pins the package version instead of @latest', () => {
    expect(BROWSER_MCP_PACKAGE).toMatch(/^@browsermcp\/mcp@\d+\.\d+\.\d+$/);
  });

  it('gives the browser server a longer handshake than the 15s default', () => {
    expect(BROWSER_MCP_HANDSHAKE_TIMEOUT_MS).toBeGreaterThan(15_000);
  });
});

describe('browserMcpFailureHint', () => {
  it('mentions the conflicting-app cause and the log path', () => {
    const hint = browserMcpFailureHint('/tmp/hc.log');
    expect(hint).toContain('another app');
    expect(hint).toContain('/tmp/hc.log');
  });

  it('omits the details line when logging is disabled', () => {
    expect(browserMcpFailureHint('')).not.toContain('details:');
  });
});

describe('browserMcpEnv', () => {
  it('forwards proxy and npm settings only, never secrets', () => {
    const out = browserMcpEnv({
      HTTPS_PROXY: 'http://proxy:8080',
      no_proxy: 'localhost',
      npm_config_registry: 'https://r.example',
      NODE_EXTRA_CA_CERTS: '/ca.pem',
      OPENAI_API_KEY: 'sk-secret',
      ANTHROPIC_API_KEY: 'sk-ant',
      EMPTY_PROXY: '',
      HTTP_PROXY: '',
    });
    expect(out).toEqual({
      HTTPS_PROXY: 'http://proxy:8080',
      no_proxy: 'localhost',
      npm_config_registry: 'https://r.example',
      NODE_EXTRA_CA_CERTS: '/ca.pem',
    });
  });

  it('attaches forwarded env to the browser server only', () => {
    const out = sessionMcpServers([other], true, { HTTPS_PROXY: 'http://p:1', SECRET: 'x' });
    expect(out[0]).toEqual(other);
    expect(out.at(-1)?.env).toEqual({ HTTPS_PROXY: 'http://p:1' });
  });

  it('sets no env when nothing needs forwarding', () => {
    expect(sessionMcpServers([], true, { SECRET: 'x' })[0]?.env).toBeUndefined();
  });
});
