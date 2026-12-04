@echo off
REM ============================================================
REM  HackerClaw launcher - Browser MCP enabled, from source.
REM  Double-click this file, or run it from any Command Prompt.
REM ============================================================

REM 1) Always run from the repo folder this .bat lives in.
cd /d "%~dp0"

REM 2) Turn OFF the insecure-TLS override (kills the node warning,
REM    keeps your API key on verified HTTPS).
set "NODE_TLS_REJECT_UNAUTHORIZED="

REM 3) Your OpenRouter key. Set it ONCE in a terminal with:
REM       setx OPENROUTER_API_KEY "sk-or-v1-...."
REM    then close/reopen the terminal. HackerClaw reads it
REM    automatically, so it never appears in this file or your
REM    command history. If you prefer, paste it on the line below
REM    instead (less safe) by removing REM and filling it in:
REM set "OPENROUTER_API_KEY=sk-or-v1-...."

if "%OPENROUTER_API_KEY%"=="" (
  echo.
  echo  [!] OPENROUTER_API_KEY is not set.
  echo      Run this once, then reopen the terminal:
  echo          setx OPENROUTER_API_KEY "sk-or-v1-...."
  echo.
  pause
  exit /b 1
)

REM 4) Launch the SOURCE (has all fixes) with Browser MCP on.
call npm run dev -- --backend openrouter --model "nvidia/nemotron-3-ultra-550b-a55b:free" --browser %*

pause
