@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"
set "NODE=node.exe"
if exist "runtime\node.exe" set "NODE=%~dp0runtime\node.exe"
"%NODE%" daowei-server\preflight.mjs
set "RC=%errorlevel%"
if not "%~1"=="--batch" pause
exit /b %RC%
