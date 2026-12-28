@echo off
chcp 65001 >nul
title WaVe Sync Server
cd /d "%~dp0"
"%~dp0nuvo-sync-server.exe" %*
echo.
pause
