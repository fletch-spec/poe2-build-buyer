@echo off
cd /d "%~dp0"
where npm >nul 2>nul || (echo Install Node.js LTS from nodejs.org first, then run this again. & pause & exit /b 1)
if not exist node_modules\electron call npm install || (pause & exit /b 1)
call npm start
