@echo off
rem Ouroboros: double-click to start. Runs a small local web server (serve.ps1, using the PowerShell
rem that comes with Windows; nothing is installed) and opens Ouroboros in Chrome or Edge.
title Ouroboros
cd /d "%~dp0"
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0serve.ps1" %*
if errorlevel 1 pause
