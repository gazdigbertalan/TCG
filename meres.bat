@echo off
chcp 65001 >nul
cd /d "%~dp0"
title Holo Hunter - eBay meres
echo.
echo  ==========================================
echo   Holo Hunter - eBay meres (kb. 50 lap)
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
echo [4/4] Meres fut, ez kb. 3-5 perc...
call pnpm --filter @tcg/worker measure
if errorlevel 1 goto hiba
echo.
echo  ==========================================
echo   KESZ! Megnyilik a Jegyzettombben az eredmeny.
echo   Ctrl+A, Ctrl+C, aztan illeszd be a chatbe.
echo  ==========================================
start "" notepad "%~dp0measure-report.md"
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
