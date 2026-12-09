@echo off
setlocal
powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%~dp0Iniciar Survival Chronicles.ps1"
if errorlevel 1 (
    echo.
    pause
    exit /b 1
)
