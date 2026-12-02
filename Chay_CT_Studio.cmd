@echo off
setlocal
cd /d "%~dp0"
set "CT_PYTHON=web\.venv\Scripts\python.exe"

if not exist "%CT_PYTHON%" (
  python -c "import sys; sys.exit(sys.version_info[:2] not in ((3, 12), (3, 13)))"
  if errorlevel 1 (
    echo Cai Python 3.12 hoac 3.13 va chon Add Python to PATH.
    goto :failed
  )
  python -m venv web\.venv
  if errorlevel 1 goto :failed
)

"%CT_PYTHON%" -m pip install -r web/requirements.txt
if errorlevel 1 goto :failed
"%CT_PYTHON%" -m pip install torch==2.15.0 --index-url https://download.pytorch.org/whl/cpu
if errorlevel 1 goto :failed

echo Mo http://127.0.0.1:8000 trong trinh duyet.
"%CT_PYTHON%" web/app.py
if errorlevel 1 goto :failed
exit /b 0

:failed
echo Khong khoi dong duoc CT Studio. Xem thong bao loi o tren.
pause
exit /b 1
