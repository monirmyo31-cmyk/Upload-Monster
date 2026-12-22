@echo off
title Upload Monster
cd /d "%~dp0server"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed. Install the LTS version from https://nodejs.org then run this again.
  start https://nodejs.org
  pause
  exit /b 1
)
if not exist node_modules (
  echo First run: installing... this takes about a minute.
  call npm install --omit=dev
)
if not exist .env (
  copy .env.example .env >nul
  echo.
  echo To turn on photo reading, paste your photo reading key into server\.env and restart this window.
  start notepad .env
)
start "" http://localhost:8080
node server.mjs
pause
