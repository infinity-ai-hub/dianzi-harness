@echo off
setlocal DisableDelayedExpansion
set "ELECTRON_RUN_AS_NODE=1"
if exist "%~dp0..\..\..\..\点子开工-Beta.exe" (
  set "DIANZI_EXE=%~dp0..\..\..\..\点子开工-Beta.exe"
  if not defined DSH_HOME (
    if defined DIANZI_HOME (set "DSH_HOME=%DIANZI_HOME%") else (set "DSH_HOME=%USERPROFILE%\.dianzi-beta")
  )
) else if exist "%~dp0..\..\..\..\点子开工.exe" (
  set "DIANZI_EXE=%~dp0..\..\..\..\点子开工.exe"
  if not defined DSH_HOME (
    if defined DIANZI_HOME (set "DSH_HOME=%DIANZI_HOME%") else (set "DSH_HOME=%USERPROFILE%\.dianzi")
  )
) else (
  set "DIANZI_EXE=%~dp0..\..\..\..\DeepSeek Harness.exe"
)
"%DIANZI_EXE%" --expose-internals "%~dp0..\..\..\app.asar\dsh\node_modules\@deepseek-ai\dsh-desktop-host\lib\cli.js" %*
exit /b %errorlevel%
