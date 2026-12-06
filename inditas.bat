@echo off
chcp 65001 >nul
cd /d "%~dp0"
title TCG Radar - inditas
echo.
echo  ==========================================
echo   TCG Radar inditasa
echo   Nem kell semmit beirnod, csak varj.
echo  ==========================================
echo.
echo Korabbi TCG Radar ablakok bezarasa...
taskkill /FI "WINDOWTITLE eq TCG Radar API*" /T /F >nul 2>&1
taskkill /FI "WINDOWTITLE eq TCG Radar worker*" /T /F >nul 2>&1
taskkill /FI "WINDOWTITLE eq TCG Radar app*" /T /F >nul 2>&1
echo.
echo [1/3] Legujabb verzio letoltese...
git pull
if errorlevel 1 goto hiba
echo.
echo [2/3] Csomagok frissitese...
call pnpm install
if errorlevel 1 goto hiba
echo.
echo [3/3] Adatbazis frissitese...
call pnpm --filter @tcg/db migrate
if errorlevel 1 goto hiba
echo.
echo Inditas: API, worker es az app (3 kulon ablak)...
start "TCG Radar API" cmd /k pnpm dev:api
start "TCG Radar worker" cmd /k pnpm dev:worker
start "TCG Radar app" cmd /k pnpm dev:mobile
echo.
echo  ==========================================
echo   KESZ! Megnyilt 3 uj ablak, ezeket hagyd nyitva.
echo   Kb. 30 masodperc mulva nyisd meg az appot a telefonon.
echo   Ez az ablak bezarhato.
echo  ==========================================
pause
exit /b 0

:hiba
echo.
echo  ==========================================
echo   HIBA tortent. Keszits kepernyokepet errol
echo   az ablakrol, es kuldd el a chatbe.
echo  ==========================================
pause
exit /b 1
