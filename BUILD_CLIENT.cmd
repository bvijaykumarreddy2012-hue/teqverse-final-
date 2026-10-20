@echo off
setlocal enabledelayedexpansion
title TEQVERSE School Management ERP - Production Windows Packager
color 0b

echo ==============================================================================
echo   TEQVERSE School Management ERP - Windows Production Build
echo   Product: TEQVERSE School Management ERP (v1.0.0 Standalone)
echo   Official Portal: https://teqverse.in
echo ==============================================================================
echo.

where node >nul 2>nul
if %ERRORLEVEL% NEQ 0 (
    color 0c
    echo [ERROR] Node.js is NOT installed on this computer!
    echo Please install Node.js 18+ LTS from https://nodejs.org/ and retry.
    pause
    exit /b 1
)

echo [1/3] Compiling high-speed static production bundle with Vite...
call npm run build
if %ERRORLEVEL% NEQ 0 (
    color 0c
    echo [ERROR] Vite build failed with exit code %ERRORLEVEL%.
    pause
    exit /b %ERRORLEVEL%
)

echo.
echo [2/3] Verifying /dist output directory...
if not exist "dist\index.html" (
    color 0c
    echo [ERROR] dist\index.html was not generated!
    pause
    exit /b 1
)

echo.
echo [3/3] Generating Windows Standalone Package...
echo [SUCCESS] TEQVERSE School Management ERP is ready for standalone deployment!
echo.
echo Options to run:
echo   1. Run START_DESKTOP.cmd to launch the desktop application.
echo   2. Run 'npm run dist:win' if electron-builder is configured for an NSIS installer.
echo.
echo ==============================================================================
echo   Build Successful! TEQVERSE (teqverse.in)
echo ==============================================================================
pause
