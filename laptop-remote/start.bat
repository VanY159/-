@echo off
chcp 65001 >nul
set PYTHONUTF8=1
title Laptop Remote
cd /d "%~dp0"
py -3 remote.py %*
pause
