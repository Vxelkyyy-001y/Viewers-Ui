@echo off
setlocal
cd /d "%~dp0"
title Build Vxelz UI Viewer EXE

where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js diperlukan hanya untuk membangun EXE secara lokal.
  echo Unduh Node.js dari https://nodejs.org/
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo [INFO] Menginstall dependency...
  call npm install
  if errorlevel 1 goto failed
)

echo [INFO] Membuat installer dan aplikasi portable Windows...
call npm run dist:win
if errorlevel 1 goto failed

echo.
echo [SUCCESS] Hasil EXE tersedia di folder release.
start "" "%~dp0release"
pause
exit /b 0

:failed
echo.
echo [ERROR] Build gagal. Periksa pesan error di atas.
pause
exit /b 1
