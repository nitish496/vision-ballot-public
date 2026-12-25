@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Install Node.js 22 LTS first, then reopen this file.
  pause
  exit /b 1
)
node scripts\esp32-settings.cjs --edit
pause
