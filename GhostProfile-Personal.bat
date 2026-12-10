@echo off
setlocal
cd /d "%~dp0"

if exist "release\win-unpacked\GhostProfile Personal.exe" (
    start "" "%~dp0release\win-unpacked\GhostProfile Personal.exe"
    exit /b 0
)

if exist "release\GhostProfile-Personal-0.1.0-Portable.exe" (
    start "" "%~dp0release\GhostProfile-Personal-0.1.0-Portable.exe"
    exit /b 0
)

echo [GhostProfile Personal] Standalone executable not found yet, starting via Electron...
start "" /b npm start
exit /b 0
