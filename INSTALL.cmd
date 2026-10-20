@echo off
setlocal enabledelayedexpansion
title TEQVERSE School Management ERP - Automated Dependency Setup
color 0b

echo ==============================================================================
echo   TEQVERSE School Management ERP - Dependency Installer
echo   Product: TEQVERSE School Management ERP (v1.0.0 Standalone)
echo   Official Portal: https://teqverse.in
echo ==============================================================================
echo.

where node >nul 2>nul
if %ERRORLEVEL% NEQ 0 (
    color 0c
    echo [ERROR] Node.js was not detected!
    echo Please download and install Node.js LTS from https://nodejs.org/
    start https://nodejs.org/
    pause
    exit /b 1
)

echo Installing Node.js packages...
call npm install
if %ERRORLEVEL% NEQ 0 (
    color 0c
    echo [ERROR] Dependency installation encountered errors.
    pause
    exit /b %ERRORLEVEL%
)

echo.
echo [SUCCESS] Dependencies installed!
echo Double-click START_DESKTOP.cmd to run TEQVERSE School Management ERP.
pause
