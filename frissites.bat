@echo off
chcp 65001 >nul
if "%~1"=="" (copy /y "%~f0" "%TEMP%\%~nx0" >nul & "%TEMP%\%~nx0" "%~dp0")
set "ROOT=%~1"
cd /d "%ROOT%"
title Holo Hunter - frissites build nelkul
rem Az app kodjanak valtozasait kuldi ki a mar telepitett beta appokra, uj build nelkul (Expo Updates).
rem Csak olyan telefonra jut el, amelyiken mar Expo Updates-es build van, es csak akkor, ha a nativ resz
rem (csomagok, engedelyek) nem valtozott. Ha igen, beta.bat kell.
git -c gc.auto=0 pull
if errorlevel 1 goto hiba
call pnpm install --filter @tcg/mobile...
if errorlevel 1 goto hiba
cd apps\mobile
call npx --yes eas-cli@latest whoami >nul 2>&1
if errorlevel 1 (
  echo.
  echo  Be kell jelentkezned az Expo fiokodba ^(ugyanaz, mint az expo.dev oldalon^).
  echo.
  call npx --yes eas-cli@latest login
  if errorlevel 1 goto hiba
)
set "EXPO_PUBLIC_API_URL=https://api.holohunter.eu"
call npx --yes eas-cli@latest update --channel preview --platform android --environment preview --message "Holo Hunter frissites" --non-interactive
if errorlevel 1 goto hiba
echo.
echo  Kesz. A telefonokon az app a kovetkezo inditaskor letolti, az utana kovetkezo inditastol latszik.
pause
exit /b 0

:hiba
echo.
echo  Hiba tortent. Kuldd el Claude-nak a fenti uzeneteket.
pause
exit /b 1
