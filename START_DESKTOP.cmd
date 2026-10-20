@echo off
setlocal enabledelayedexpansion
title TEQVERSE School Management ERP - Standalone Desktop Launcher
color 0b

echo ==============================================================================
echo   TEQVERSE School Management ERP (v1.0.0 Commercial Standalone)
echo   Tagline: Technology Beyond Boundaries
echo   Official Portal: https://teqverse.in
echo ==============================================================================
echo.

where node >nul 2>nul
if %ERRORLEVEL% NEQ 0 (
    color 0c
    echo [ERROR] Node.js is NOT installed on this computer!
    echo Please install Node.js 18+ from https://nodejs.org/
    start https://nodejs.org/
    pause
    exit /b 1
)

if not exist "node_modules\" (
    echo [INFO] First-time setup detected. Installing packages...
    call npm install
    if %ERRORLEVEL% NEQ 0 (
        color 0c
        echo [ERROR] Installation failed. Check internet connectivity.
        pause
        exit /b 1
    )
)

echo Starting TEQVERSE School ERP Desktop Service on Port 3000...
echo.

:: Automatically open default browser after 2 seconds
start /min cmd /c "timeout /t 2 /nobreak >nul && start http://localhost:3000"

:: Start the fast desktop runner
if exist "dist\index.html" (
    node desktop-server.cjs
) else (
    call npm run dev
)

pause
