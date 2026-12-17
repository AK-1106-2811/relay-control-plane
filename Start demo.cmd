@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>&1
if errorlevel 1 (
  echo Install Node.js 24 and open this file again.
  pause
  exit /b 1
)
if not exist "node_modules\express" (
  call npm ci
  if errorlevel 1 goto failed
)
if not exist "dist\index.html" (
  call npm run build
  if errorlevel 1 goto failed
)
set "MODE=demo"
set "NODE_ENV=development"
set "PORT=4310"
echo Open http://127.0.0.1:4310 in your browser when Relay is listening.
node server/index.js
if errorlevel 1 goto failed
exit /b
:failed
echo Relay could not start. Check Node.js 24, internet access and port 4310.
pause
exit /b 1
