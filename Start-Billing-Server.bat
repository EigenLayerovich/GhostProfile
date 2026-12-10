@echo off
setlocal
cd /d "%~dp0"
echo [GhostProfile] Starting SaaS Auth & Billing Server on http://127.0.0.1:4000 ...
echo Keep this window open while testing Login, Subscriptions, and License Keys locally.
echo.
if not exist "dist\server\index.cjs" (
    call npm run build:main
)
node dist\server\index.cjs
pause
