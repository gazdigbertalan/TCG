@echo off
chcp 65001 >nul
rem runs from a copy in %TEMP%: "git pull" may rewrite this file while it runs
if "%~1"=="" (copy /y "%~f0" "%TEMP%\%~nx0" >nul & "%TEMP%\%~nx0" "%~dp0")
set "ROOT=%~1"
cd /d "%ROOT%"
title Holo Hunter - beta APK
echo.
echo  ==========================================
echo   Beta APK keszitese (onallo app, a teszteloknek is)
echo   Az APK az Expo felhojeben keszul, kb. 15-25 perc.
echo  ==========================================
echo.
echo [1/5] Legujabb verzio letoltese...
git -c gc.auto=0 pull
if errorlevel 1 goto hiba
echo.
echo [2/5] Csomagok frissitese...
call pnpm install --filter @tcg/mobile...
if errorlevel 1 goto hiba
cd apps\mobile
echo.
echo [3/5] Expo bejelentkezes ellenorzese...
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
echo [4/5] Bejelentkezesi kulcs atadasa az Expo-nak...
for /f "tokens=1,* delims==" %%a in ('findstr /b "EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY=" .env') do set CLERKKEY=%%b
if "%CLERKKEY%"=="" (
  echo  Nem talalom a Clerk kulcsot az apps\mobile\.env fajlban.
  goto hiba
)
call npx --yes eas-cli@latest env:create --name EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY --value %CLERKKEY% --environment preview --visibility plaintext --force --non-interactive
if errorlevel 1 goto hiba
echo.
echo [5/5] APK keszitese a felhoben...
echo  Ha kerdez valamit ^(pl. "Generate a new Android Keystore?"^), csak nyomj Entert.
echo.
call npx --yes eas-cli@latest build --profile preview --platform android
if errorlevel 1 goto hiba
echo.
echo  ==========================================
echo   KESZ! Fent latsz egy linket es egy QR-kodot.
echo   Nyisd meg a telefonon (vagy olvasd be a QR-kodot),
echo   toltsd le es telepitsd. Ez onallo app: nem kell hozza a geped.
echo   Ugyanezt a linket kuldheted a teszteloknek is.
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
