@echo off
title IroKiku - JFT Listening Studio (Port 3100)
cd /d "D:\Irodori\irokiku"
echo Starting IroKiku on http://localhost:3100 ...
start "" "http://localhost:3100"
call npm.cmd run start
pause
