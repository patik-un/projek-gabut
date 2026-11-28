@echo off
REM ======================================================
REM Build Windows installer for Event Booth Studio
REM Jalankan file ini dari Windows.
REM ======================================================
echo ========================================
echo  Event Booth Studio — Windows Build
echo ========================================

cd /d "%~dp0"

REM ---- 1. Prepare Python Backend Environment ----
echo.
echo [1/4] Preparing Python backend environment...
cd backend

if not exist ".venv" (
    echo Creating Python virtual environment...
    python -m venv .venv
    if errorlevel 1 goto :failed
)

call .venv\Scripts\activate.bat
if errorlevel 1 goto :failed

echo Installing dependencies...
python -m pip install -r requirements.txt
if errorlevel 1 goto :failed

call deactivate
cd ..

REM ---- 2. Install Frontend Dependencies ----
echo.
echo [2/4] Installing frontend dependencies...
cd frontend
call npm ci
if errorlevel 1 goto :failed
call npm test
if errorlevel 1 goto :failed

REM ---- 3. Publish Windows camera bridge ----
echo.
echo [3/4] Building Canon FC.SDK bridge for Windows x64...
set "EVENT_BOOTH_FCSDK_PUBLISH_DIR=%~dp0.build\event-booth-fcsdk"
powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts\publish-windows-camera-bridge.ps1
if errorlevel 1 goto :failed

REM ---- 4. Build Tauri NSIS Installer ----
echo.
echo [4/4] Building Windows installer...
call npm run tauri build -- --bundles nsis --config src-tauri/tauri.ci.conf.json
if errorlevel 1 goto :failed

echo.
echo ========================================
echo  Build selesai!
echo  Hasil: frontend\src-tauri\target\release\bundle\nsis\
echo ========================================
pause

exit /b 0

:failed
echo Build gagal. Periksa pesan error di atas.
exit /b 1
