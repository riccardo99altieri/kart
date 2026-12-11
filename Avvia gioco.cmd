@echo off
setlocal
cd /d "%~dp0"
if not exist node_modules call npm install
call npm run build
if errorlevel 1 pause & exit /b 1
echo.
echo Dal telefono, sulla stessa rete Wi-Fi, apri l'indirizzo "Network" qui sotto.
echo Per chiudere il gioco chiudi questa finestra.
call npm run preview -- --open
