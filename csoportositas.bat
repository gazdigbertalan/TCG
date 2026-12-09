@echo off
chcp 65001 >nul
rem runs from a copy in %TEMP%: "git pull" may rewrite this file while it runs
if "%~1"=="" (copy /y "%~f0" "%TEMP%\%~nx0" >nul & "%TEMP%\%~nx0" "%~dp0")
set "ROOT=%~1"
cd /d "%ROOT%"
title Holo Hunter - csoportositas ellenorzese
echo.
echo  ==========================================
echo   Holo Hunter - csoportositas ellenorzese (kb. 70 lap)
echo   Nem kell semmit beirnod, csak varj.
echo  ==========================================
echo.
echo [1/4] Legujabb verzio letoltese...
git -c gc.auto=0 pull
if errorlevel 1 goto hiba
echo.
echo [2/4] Csomagok frissitese...
call pnpm install
if errorlevel 1 goto hiba
echo.
echo [3/4] Adatbazis frissitese...
call pnpm --filter @tcg/db migrate
if errorlevel 1 goto hiba
echo.
echo [4/4] Ellenorzes fut (kb. 70 lap), ez kb. 8-12 perc...
call pnpm --filter @tcg/worker group-audit
if errorlevel 1 goto hiba
echo.
echo  ==========================================
echo   KESZ! Megnyilik a Jegyzettombben az eredmeny.
echo   Ctrl+A, Ctrl+C, aztan illeszd be a chatbe.
echo  ==========================================
start "" notepad "%ROOT%group-audit-report.md"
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
