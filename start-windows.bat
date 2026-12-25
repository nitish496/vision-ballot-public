@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo ERROR: Install Node.js 22 LTS with npm, then reopen this file.
  pause
  exit /b 1
)
node scripts\esp32-settings.cjs
if errorlevel 1 (
  echo Could not restore ESP32 settings. Check the message above.
  pause
  exit /b 1
)
node scripts\start-demo.cjs
if errorlevel 1 (
  echo.
  echo Startup failed. Read the error above. See startup-error.txt for details.
  pause
  exit /b 1
)
