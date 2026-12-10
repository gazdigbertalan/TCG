@echo off
chcp 65001 >nul
rem runs from a copy in %TEMP%: "git pull" may rewrite this file while it runs
if "%~1"=="" (copy /y "%~f0" "%TEMP%\%~nx0" >nul & "%TEMP%\%~nx0" "%~dp0")
set "ROOT=%~1"
cd /d "%ROOT%"
title Holo Hunter - uj APK
echo.
echo  ==========================================
echo   Uj Holo Hunter APK keszitese (kamera, galeria, megosztas)
echo   Az APK az Expo felhojeben keszul, kb. 15-25 perc.
echo  ==========================================
echo.
echo [1/4] Legujabb verzio letoltese...
git -c gc.auto=0 pull
if errorlevel 1 goto hiba
echo.
echo [2/4] Csomagok frissitese...
call pnpm install --filter @tcg/mobile...
if errorlevel 1 goto hiba
cd apps\mobile
echo.
echo [3/4] Expo bejelentkezes ellenorzese...
call npx --yes eas-cli@latest whoami >nul 2>&1
if errorlevel 1 (
  echo.
  echo  Be kell jelentkezned az Expo fiokodba ^(ugyanaz, mint az expo.dev oldalon^).
  echo  Ird be az e-mail cimed / felhasznaloneved, majd a jelszavad, es nyomj Entert.
  echo  A jelszo gepeles kozben nem latszik, ez normalis.
  echo.
  call npx --yes eas-cli@latest login
  if errorlevel 1 goto hiba
)
echo.
echo [4/4] APK keszitese a felhoben...
echo  Ha kerdez valamit ^(pl. "Generate a new Android Keystore?"^), csak nyomj Entert.
echo.
call npx --yes eas-cli@latest build --profile development --platform android
if errorlevel 1 goto hiba
echo.
echo  ==========================================
echo   KESZ! Fent latsz egy linket es egy QR-kodot.
echo   Nyisd meg a telefonon (vagy olvasd be a QR-kodot),
echo   toltsd le es telepitsd az APK-t a regi app helyere.
echo   Utana inditsd el az inditas.bat-ot, ahogy eddig.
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
