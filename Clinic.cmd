@echo off
setlocal
cd /d "%~dp0"
if not exist node_modules\tsx (
  echo Run npm ci in this folder first.
  pause
  exit /b 1
)
call npm.cmd run logins
if errorlevel 1 (
  pause
  exit /b 1
)
echo Open http://127.0.0.1:5173/login
curl.exe --noproxy "*" --silent --fail --max-time 3 http://127.0.0.1:5173/api/public/profile >NUL
if errorlevel 1 (
  call npm.cmd run dev
) else (
  echo The clinic is already running.
  pause
)
