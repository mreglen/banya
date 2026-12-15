@echo off
setlocal
cd /d "%~dp0"
where bash >nul 2>nul
if errorlevel 1 (
  echo Ошибка: не найден Git Bash ^(команда bash^). Установите Git for Windows или запустите deploy-prod.sh из Git Bash.
  exit /b 1
)
bash deploy-prod.sh %*
exit /b %ERRORLEVEL%
