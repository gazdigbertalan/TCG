@echo off
chcp 65001 >nul
rem runs from a copy in %TEMP%: "git pull" may rewrite this file while it runs
if "%~1"=="" (copy /y "%~f0" "%TEMP%\%~nx0" >nul & "%TEMP%\%~nx0" "%~dp0")
set "ROOT=%~1"
cd /d "%ROOT%"
title Holo Hunter - inditas
echo.
echo  ==========================================
echo   Holo Hunter inditasa
echo   Nem kell semmit beirnod, csak varj.
echo  ==========================================
echo.
echo Korabbi Holo Hunter ablakok bezarasa...
taskkill /FI "WINDOWTITLE eq Holo Hunter API*" /T /F >nul 2>&1
taskkill /FI "WINDOWTITLE eq Holo Hunter worker*" /T /F >nul 2>&1
taskkill /FI "WINDOWTITLE eq Holo Hunter app*" /T /F >nul 2>&1
echo.
echo [1/3] Legujabb verzio letoltese...
git -c gc.auto=0 pull
if errorlevel 1 goto hiba
echo.
echo [2/3] Csomagok frissitese...
call pnpm install
if errorlevel 1 goto hiba
echo.
echo [3/3] Az app a felhoben futo szervert hasznalja...
powershell -NoProfile -Command "$f='apps\mobile\.env'; $u='EXPO_PUBLIC_API_URL=https://tcgapi-production-305b6363.up.railway.app'; if (Test-Path $f) { $c = Get-Content $f | Where-Object { $_ -notmatch '^EXPO_PUBLIC_API_URL=' } } else { $c = @() }; Set-Content $f (@($u) + $c)"
if errorlevel 1 goto hiba
echo.
echo Inditas: az app (a szerver es a worker a felhoben fut)...
start "Holo Hunter app" cmd /k pnpm dev:mobile
echo.
echo  ==========================================
echo   KESZ! Megnyilt 1 uj ablak, ezt hagyd nyitva.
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
