@echo off
setlocal
cd /d "%~dp0"
if not exist ".venv\Scripts\python.exe" (
  echo Run setup.cmd first.
  exit /b 1
)
if not exist "frontend\build\index.html" (
  call npm.cmd --prefix frontend run build
  if errorlevel 1 exit /b 1
)
echo WithLove is available at http://127.0.0.1:8000
echo Press Ctrl+C to stop.
".venv\Scripts\python.exe" -m uvicorn backend.server:app --host 127.0.0.1 --port 8000
