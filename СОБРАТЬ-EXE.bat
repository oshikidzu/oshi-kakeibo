@echo off
chcp 65001 >nul
title Сборка OSHI Kakeibo
cd /d "%~dp0"

echo ============================================
echo   OSHI Kakeibo - сборка .exe
echo ============================================
echo.

REM ---------- Шаг 1: зависимости ----------
if exist "node_modules\7zip-bin\win\x64\7za.exe" (
  echo Шаг 1 из 3: зависимости уже стоят.
) else (
  echo Шаг 1 из 3: ставлю зависимости - 1-3 минуты, нужен интернет...
  call npm install
  if errorlevel 1 goto fail
)
echo.

REM ---------- Шаг 2: кэш инструментов сборщика ----------
set "CACHE=%LOCALAPPDATA%\electron-builder\Cache\winCodeSign"
set "VENDOR=%CACHE%\winCodeSign-2.6.0"

if exist "%CACHE%" (
  echo Шаг 2 из 3: проверяю кэш сборщика...
  if exist "%VENDOR%\windows-10\x64\signtool.exe" (
    echo   Всё на месте.
  ) else (
    echo   Кэш повреждён - чищу и пересобираю.
    rmdir /s /q "%CACHE%" 2>nul
  )
)

if not exist "%VENDOR%\windows-10\x64\signtool.exe" (
  echo Шаг 2 из 3: готовлю кэш сборщика...
  if exist "winCodeSign-patched.7z" (
    echo   Распаковываю готовый архив из папки программы...
    "%~dp0node_modules\7zip-bin\win\x64\7za.exe" x "winCodeSign-patched.7z" -o"%CACHE%" -y -bso0 -bsp0
  ) else (
    echo   Готового архива нет - иду обходным путём.
    goto needadmin
  )
  if not exist "%VENDOR%\windows-10\x64\signtool.exe" (
    echo   Не получилось распаковать архив.
    goto needadmin
  )
)
echo.

:build
echo Шаг 3 из 3: собираю .exe - 2-5 минут, не закрывай окно...
echo.
call npx electron-builder --win
if errorlevel 1 goto fail

echo.
echo ============================================
echo  ГОТОВО! Файлы в папке dist:
echo    OSHI Kakeibo Setup 1.0.0.exe  - установщик
echo    OSHI Kakeibo 1.0.0.exe        - без установки
echo ============================================
echo.
start "" "dist"
pause
exit /b 0

:needadmin
echo.
echo   Windows не даёт сборщику создавать служебные ссылки
echo   без прав администратора. Сейчас появится запрос -
echo   нажми "Да", сборка продолжится автоматически.
echo.
pause
powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
exit /b

:fail
echo.
echo ============================================
echo  ОШИБКА.
echo  Скопируй текст выше и пришли мне.
echo ============================================
pause
exit /b 1
