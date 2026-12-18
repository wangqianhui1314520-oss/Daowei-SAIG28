@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"
title 到位 2.1 - 参赛版
set "DAOWEI_AI=local"
set "NODE=node.exe"
if exist "runtime\node.exe" set "NODE=%~dp0runtime\node.exe"
if not exist "dist\index.html" (
 echo 请在源码目录运行 npm ci 和 npm run build，或直接解压使用 Windows 版。
 pause
 exit /b 1
)
echo 到位 / SAIG 28 - 仅在本项目可信局域网中使用。按 Ctrl+C 退出。
"%NODE%" daowei-server\server.mjs --lan --open
if errorlevel 1 pause
