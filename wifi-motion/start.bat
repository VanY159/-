@echo off
chcp 65001 >nul
cd /d "%~dp0"
title Wi-Fi датчик руху

rem Шукаємо Python: спершу лаунчер py, потім python
set PY=
where py >nul 2>nul && set PY=py
if not defined PY if exist "%LOCALAPPDATA%\Programs\Python\Launcher\py.exe" set PY="%LOCALAPPDATA%\Programs\Python\Launcher\py.exe"
if not defined PY (
  python -c "import sys" >nul 2>nul && set PY=python
)
if not defined PY (
  echo Python не знайдено.
  echo Встанови його з https://www.python.org/downloads/ і постав галочку "Add python.exe to PATH".
  start https://www.python.org/downloads/
  pause
  exit /b 1
)

echo Запускаю з СПРАВЖНІМ сигналом Wi-Fi цього ноутбука (без імітації)...
start "" http://localhost:8765
%PY% wifi_motion.py --source system %*
echo.
echo Програма зупинилась. Якщо вище є помилка, скинь її текст Claude.
pause
