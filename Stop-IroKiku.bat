@echo off
title Stop IroKiku Server (Port 3100)
echo Stopping IroKiku server on port 3100...
set "FOUND=0"
for /f "tokens=5" %%a in ('netstat -ano ^| findstr :3100 ^| findstr LISTENING') do (
    set "FOUND=1"
    echo Killing PID %%a...
    taskkill /f /pid %%a >nul 2>&1
)
if "%FOUND%"=="1" (
    echo Port 3100 has been released.
) else (
    echo No process is currently listening on port 3100.
)
timeout /t 2 >nul
