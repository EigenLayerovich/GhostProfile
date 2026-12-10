@echo off
setlocal
cd /d "%~dp0"

if exist "release\win-unpacked\GhostProfile.exe" (
    start "" "%~dp0release\win-unpacked\GhostProfile.exe"
    exit /b 0
)

if exist "release\GhostProfile-0.1.0-Portable.exe" (
    start "" "%~dp0release\GhostProfile-0.1.0-Portable.exe"
    exit /b 0
)

echo [GhostProfile] Standalone executable not found yet, starting via Electron...
start "" /b npm start
exit /b 0
