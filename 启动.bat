@echo off
chcp 936 >nul
title WorkLedger 本地服务（关闭本窗口结束）
cd /d "%~dp0"
set PORT=8787
echo ============================================
echo   WorkLedger 工作台账
echo   本地服务地址：http://127.0.0.1:%PORT%/index.html
echo ============================================
where python >nul 2>nul
if not errorlevel 1 (
  start "WorkLedger Server" /min cmd /c "python -m http.server %PORT%"
  goto :open
)
where py >nul 2>nul
if not errorlevel 1 (
  start "WorkLedger Server" /min cmd /c "py -3 -m http.server %PORT%"
  goto :open
)
echo [提示] 未检测到 Python，改为直接打开 index.html
start "" "%~dp0index.html"
pause
exit /b

:open
timeout /t 2 >nul
start "" "http://127.0.0.1:%PORT%/index.html"
echo.
echo 服务已启动，浏览器中打开后请点击左下角“浏览器本地存储”，在设置页连接 data 目录。
echo 停止服务：关闭任务栏中的 "WorkLedger Server" 窗口。
echo.
pause