# HackerClaw — Master Fix, Setup & Operations Guide

**Audience:** anyone who clones this repo and has to make it work — you, a teammate, or an instructor doing QA.
**Goal of the tool:** an agentic pen-testing CLI that can drive a *real browser* (via Browser MCP) like a human to find and exploit web vulnerabilities, and run HTTP/shell tooling, against **authorized** targets and CTFs.

> If you read nothing else, read **§1 (the one true way to launch)** and **§6 (troubleshooting)**.

---

## 0. The single most important clarification

There are **two completely different "browser" systems** in this project. Almost every problem so far came from confusing them.

| System | Tool name(s) | What it does | Needs |
|---|---|---|---|
| **Browser MCP** (what you want) | `mcp_browser_browser` | **Drives a real Chrome tab** — navigate, click, fill, read the rendered page, like a human | `--browser` flag **+** the *Browser MCP* Chrome extension (browsermcp.io) connected to a tab |
| **Passive capture** | `browser_capture_*` | Only **reads HTTP traffic** already forwarded from Burp or a capture extension. It never clicks anything. | Nothing to drive; it just waits for traffic |

**There is NO "HackerClaw Chrome extension."** When the model said *"install the HackerClaw extension and browse the app,"* that was the model mis-reading the passive `browser_capture_*` tools. The extension you actually install is **Browser MCP** (browsermcp.io) — the one whose popup says *"Connected to the Browser MCP server."* The fixes in §3 stop the model from ever sending you down the capture path again.

**Why the cloud assistant couldn't run it for you:** the labs are only reachable from *your* network. A cloud sandbox is egress-locked (`blocked-by-allowlist`). Your laptop reaches the labs fine — which is exactly why the tool must run locally. This is not a bug in the project.

---

## 1. The one true way to launch (do this, nothing else)

### One-time setup
```bat
:: 1. Install Node.js 20+ from https://nodejs.org  (check: node -v)

:: 2. From the repo folder:
npm install

:: 3. Save your OpenRouter key ONCE so it never touches your command history again:
setx OPENROUTER_API_KEY "sk-or-v1-YOURKEY"
::    (close and reopen the terminal after this)
```

### Every launch
Double-click **`run-hackerclaw.bat`** (in the repo root), *or* run from a terminal **inside the repo**:
```bat
npm run dev -- --browser
```
That's it. The launcher sets the folder, clears the insecure-TLS warning, and passes `--browser`.

### Then connect the browser
1. In Chrome, install the **Browser MCP** extension (browsermcp.io) and pin it.
2. Open your target tab (the live CTF/lab URL).
3. Click the extension → **Connect**. It must say **"Connected to the Browser MCP server."**
4. In HackerClaw:
   ```
   use the browser to test <URL> and find the issues
   ```

**Never** launch the bare `hackerclaw` binary for now — it's a *frozen old build without any of these fixes*. Always use `npm run dev` (runs the live source) until you rebuild the binary (§7).

---

## 2. Root causes of the "infinite loop" (all now fixed or documented)

| # | Symptom you saw | Real cause | Status |
|---|---|---|---|
| 1 | *"I don't have an `mcp_browser_browser` tool"* | Launched **without `--browser`** → the browser tool was never registered | **Fixed** by always launching via the launcher/`--browser` (§1) |
| 2 | Ran the **old binary** from `C:\Users\egypt` | Wrong executable, wrong folder | **Fixed** by `run-hackerclaw.bat` (always correct folder + source) |
| 3 | Agent called `browser_capture_status` + told you to "install the HackerClaw extension" | Passive capture tool's description hijacked "use browser"; model drifted | **Fixed** in code (§3.2, §3.3) |
| 4 | Loaded a skill → browser tool blocked → fell back to curl | Skill `allowed-tools` lists didn't include MCP tools | **Fixed** in code (§3.4) |
| 5 | `Invoke-WebRequest : ... 'SessionVariable'` on every curl | PowerShell aliases `curl` → `Invoke-WebRequest` | **Fixed** in code (§3.5) |
| 6 | `Request timed out` connecting Browser MCP | SDK dropped proxy/CA env; 15 s handshake too short for first-run download | **Fixed** in code (§3.1) |
| 7 | Had to retype `--backend/--api-key/--model` every time | Startup flags aren't auto-saved | **Fixed** by `/provider` (persists) + env var + presets (§4) |
| 8 | `Confirmed Finding: JSON Parse error` | Weak model emitted invalid tool-call JSON | **Mitigated** — use a stronger model / keep titles short (§5) |

---

## 3. Code changes applied in this repo (what and why)

All changes keep Browser MCP **opt-in per session** (a deliberate safety design) and keep per-call permission prompts.

1. **`src/tools/mcpServers.ts`**
   - Pinned the package: `@browsermcp/mcp@2.5.0` (not `@latest` — supply-chain safety).
   - Added `browsermcp` to the recognized browser names (so a stray config entry can't auto-start a duplicate).
   - `browserMcpEnv()` forwards **only** proxy + CA + npm env vars (`HTTPS_PROXY`, `NO_PROXY`, `npm_config_*`, `NODE_EXTRA_CA_CERTS`, `SSL_CERT_FILE`, `NODE_OPTIONS`) to the child — never your API keys. *This was the actual cause of the handshake timeout behind a proxy.*
   - 60 s handshake for the browser server; actionable failure hint.
2. **`src/tools/mcp.ts`** — per-server handshake timeout option.
3. **`src/cli/index.ts`** — gives the browser server the longer timeout; on failure prints a hint + the log-file path.
4. **`src/logger/logger.ts`** — exposes `logFilePath()`.
5. **`src/agent/systemPrompt.ts`** — when `--browser` is active, injects guidance: *drive the page with `mcp_browser_browser`; NEVER call `browser_capture_*` or tell the user to install an extension for "use the browser."*
6. **`src/agent/agent.ts`** — **MCP tools (`mcp_*`) are exempt from the skill allow-list gate.** Loading `ssti`/`ssrf`/etc. no longer kicks the agent off the browser. (Still permission-gated per call.)
7. **`src/tools/toolDisplay.ts`** — labels the Browser MCP 2.x `mcp_browser_browser` tool and shows its command lines in the permission prompt.
8. **`src/tools/shell.ts`** — on Windows, strips the `curl`/`wget`/`cat` PowerShell aliases so `curl` hits the real `curl.exe` on the first try.
9. **`src/tools/browserCapture.ts`** — `browser_capture_status` now describes itself as **passive** and redirects to `mcp_browser_browser` for actual browser control.
10. **`src/llm/providers.ts` + `src/llm/models.ts`** — added agentic model **presets** to the OpenRouter picker (see §4); recommended models now only *reorder* models your key actually has.
11. **`README.md`** — Browser MCP section + troubleshooting.
12. **`run-hackerclaw.bat`** — the foolproof launcher.

**Validation:** `npm run typecheck`, `npm run lint`, and **709 unit tests** all pass. New tests cover: the `browsermcp` alias, env forwarding, the longer handshake, the MCP-tool skill-gate exemption, the Browser MCP 2.x tool display, and the Windows curl-alias stripping.

---

## 4. Models — choose once, never retype

### Why you were retyping flags
Passing `--api-key`/`--model` at startup does **not** save them. But choosing a model **inside the app** does: the `/provider` flow calls `config.save()` → written to `~/.hackerclaw/config.json`. **Set it once, then just launch `npm run dev -- --browser`.**

### OpenRouter (nemotron, Qwen, etc.)
These are now **presets in the picker**. Inside HackerClaw:
```
/provider
```
→ pick **OpenRouter** → (key auto-read from `OPENROUTER_API_KEY`) → pick the model from the list, e.g.:
- `nvidia/nemotron-3-ultra-550b-a55b:free`  (free tier — rate-limited; the non-`:free` id is the same model without caps)
- `qwen/qwen3-coder:free` / `qwen/qwen3-coder`
- `anthropic/claude-3.7-sonnet`  (most reliable for tool-calls; paid)

One-shot flag form (also works):
```bat
npm run dev -- --backend openrouter --model "nvidia/nemotron-3-ultra-550b-a55b:free" --browser
```

### SovereignEG (self-hosted Qwen, openai-compat)
This endpoint has a custom base URL, so set it via `/provider` once (it persists):
```
/provider → openai-compat
  base URL: https://backend.sovereigneg.com/v1
  API key:  sk-...
  model:    SovereignEG/Qwen3.8-27B-FP8
```
Or one-shot:
```bat
npm run dev -- --backend openai-compat --base-url "https://backend.sovereigneg.com/v1" --api-key "sk-..." --model "SovereignEG/Qwen3.8-27B-FP8" --yolo --browser
```
> `--yolo` skips per-command approval prompts — convenient for CTF speed, but it means tools run without asking. Only use it on targets you're authorized to attack.

### Switching keys/providers mid-session
Just run `/provider` again, or `/model` to swap models. Both persist.

---

## 5. Model reliability (the one thing code can't fully fix)

Driving the browser and tooling is solved. **Actually finding a flag is the model's job.** Observations:
- **`SovereignEG/Qwen3.8-27B-FP8` and small `:free` models** frequently emit malformed tool-call JSON (the `Confirmed Finding: Unterminated string` error) and drift between tools. A 27 B model is below HackerClaw's own recommended size (it warns: *"sub-70b models may be unreliable for agentic tool calls"*).
- **For QA/CTF where it must *reliably* solve challenges,** prefer a stronger tool-call model: `anthropic/claude-3.7-sonnet` (or similar) via OpenRouter. Night-and-day difference in multi-step exploitation.
- **Help a weak model** by naming the tool and the technique: e.g. `use the mcp_browser_browser tool: goto <url> then snapshot -i`, or for SSRF `try making the server fetch http://127.0.0.1/ and cloud metadata 169.254.169.254`.
- Keep finding titles short/ASCII to avoid the JSON break.

---

## 6. Troubleshooting runbook (if X, do Y)

**A. Extension still says "Waiting for the Browser MCP server."**
→ HackerClaw isn't running with `--browser`, or the server failed to start.
  1. Confirm the tool is registered: `npm run dev -- --browser --list-tools` → you must see `- mcp_browser_browser`.
  2. If it's missing, read the `mcp browser:` line printed at startup (it now includes the log path) and check: another app (Claude Desktop/Cursor) already running Browser MCP → close it; first-run download blocked → check network/proxy.

**B. Agent calls `browser_capture_status` / tells you to install an extension.**
→ You're on the **old build** or not using `--browser`. Relaunch via `run-hackerclaw.bat`. If it still happens, name the tool explicitly: `use the mcp_browser_browser tool: goto <url> then snapshot -i`.

**C. `Invoke-WebRequest : Cannot bind parameter ...` (curl fails).**
→ Old build. The fix is in `src/tools/shell.ts`; make sure you're running `npm run dev` (source), not the binary. As a manual fallback, tell the agent to use `curl.exe` explicitly.

**D. `Request timed out` when Browser MCP starts.**
→ First-run package download is slow/blocked. Pre-install once: `npm i -g @browsermcp/mcp@2.5.0`. If behind Burp/a TLS proxy, point `NODE_EXTRA_CA_CERTS` at that proxy's CA cert instead of disabling TLS.

**E. `NODE_TLS_REJECT_UNAUTHORIZED=0` warning.**
→ The launcher clears it per-run. To remove permanently: `setx NODE_TLS_REJECT_UNAUTHORIZED ""` then reopen the terminal. If OpenRouter then fails with a cert error, a proxy/AV is intercepting TLS → use `NODE_EXTRA_CA_CERTS`, don't re-disable verification.

**F. `Confirmed Finding: JSON Parse error`.**
→ Weak model. Switch to a 70B+/Claude-class model (§5), or retry with a short finding title.

**G. "Reached max steps (20)" / auto-compacted.**
→ Normal on long runs; the 16k context is tight. Let it continue, or raise `--max-steps`. A model with a bigger context window helps.

**H. Target returns 403 `blocked-by-allowlist`.**
→ That's a *sandbox/proxy* block, not the lab. Run on your own machine/network. Only the local machine can reach the CTF boxes.

---

## 7. Rebuilding the standalone binary (optional)
`npm run dev` is the source of truth and always current. If you want a single `hackerclaw.exe` that includes these fixes:
```bat
:: needs Bun — https://bun.sh
bun build src/cli/index.ts --compile --outfile hackerclaw.exe
```
Even then you must still pass `--browser` each session (by design), so the launcher stays the easiest path.

---

## 8. Optional: web-vuln knowledge (BSCP notes)
The BSCP study notes (`https://github.com/botesjuan/Burp-Suite-Certified-Practitioner-Exam-Study`) are a strong reference for the web vulns this tool targets. **Not required to run.** To make the agent *use* them, they'd be added as HackerClaw **skills** under `skills/<name>/SKILL.md` (same format as the existing `ssti`, `ssrf`, `xss` skills), distilling each technique into a short playbook + payloads. Track that as a follow-up; it improves solve rate but isn't a prerequisite.

---

## 9. QA / instructor verification checklist
```
[ ] git clone <repo> && cd hackerclaw && npm install
[ ] npm run ci                       # typecheck + lint + 709 tests + build + smoke
[ ] setx OPENROUTER_API_KEY "..."    # or use /provider
[ ] npm run dev -- --browser --list-tools   # shows mcp_browser_browser
[ ] Browser MCP extension → Connect on a target tab  (says "Connected")
[ ] In app: use the browser to test <authorized target>   → see ⚙ Browser calls, not browser_capture_status
[ ] Pick a strong model via /provider for reliable multi-step solves
```

---

## 10. Appendix — Master prompt for a local coding agent

Paste this into a coding agent **running on the machine with the repo and network access to the targets** (Claude Code, Cursor, etc.) to verify, finish, and extend the work:

> You are a senior TypeScript engineer + pentest tooling dev working in the HackerClaw repo. The repo already contains fixes for Browser MCP connection, Windows PowerShell curl aliasing, skill-gating of MCP tools, proxy/CA env forwarding, and OpenRouter model presets (see `HACKERCLAW_MASTER_GUIDE.md` §3). Your tasks:
> 1. Run `npm run ci` and confirm typecheck, lint, and all tests pass. Report any failure verbatim.
> 2. Launch `npm run dev -- --browser --list-tools` and confirm `mcp_browser_browser` is registered. If not, diagnose from the `mcp browser:` startup line + the log file.
> 3. With the Browser MCP extension connected to an **authorized** lab/CTF tab, run `use the browser to test <URL> and find the issues`. Confirm the agent drives the browser (`⚙ Browser`), does NOT fall back to `browser_capture_status`, and curl commands succeed first try. Capture the transcript.
> 4. If the model drifts or emits malformed tool-call JSON, switch to a 70B+/Claude-class model via `/provider` and re-run. Report which model reliably completes multi-step exploitation.
> 5. (Optional) Convert the BSCP web-vuln notes (`github.com/botesjuan/Burp-Suite-Certified-Practitioner-Exam-Study`) into HackerClaw skills under `skills/<vuln>/SKILL.md`, matching the existing `ssti`/`ssrf`/`xss` skill format (name, when-to-use, short playbook, `allowed-tools`, payload files). One skill per major web-vuln class. Run the skill conformance tests.
> 6. Keep Browser MCP opt-in per session; keep per-call permission prompts; never forward API keys to the MCP child. Only operate against targets the user is authorized to test.
> Output: findings per task, a diff summary per file, test results, and anything still unresolved.
