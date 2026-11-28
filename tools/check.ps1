#Requires -Version 5.1
<#
  Verificación completa en Windows: compila con zig, pasa el self-test del
  mapa, genera las capturas y hace smoke test interactivo.
  Uso: powershell -ExecutionPolicy Bypass -File tools\check.ps1
  Requiere: zig en PATH y raylib 5.5 en $env:RAYLIB_DIR
  (include\ + lib\libraylib.a + lib\raylib.dll).
#>
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

if (-not $env:RAYLIB_DIR) { throw 'RAYLIB_DIR no definido (ej: C:\libs\raylib-5.5_win64_mingw-w64)' }
$inc = Join-Path $env:RAYLIB_DIR 'include'
$lib = Join-Path $env:RAYLIB_DIR 'lib'
New-Item -ItemType Directory -Force -Path build | Out-Null

zig cc -target x86_64-windows-gnu -std=c99 -O2 -Wall -Wextra "-I$inc" `
  src\main.c src\mapa.c src\render.c src\jugador.c src\hud.c src\net_local.c src\pixel.c `
  -o build\juego.exe "-L$lib" -lraylib -lgdi32 -lopengl32 -lwinmm
if ($LASTEXITCODE -ne 0) { throw 'falló la compilación' }

zig cc -target x86_64-windows-gnu -std=c99 -O2 -Wall -Wextra -DMAPA_TEST src\mapa.c -o build\mapa_test.exe
if ($LASTEXITCODE -ne 0) { throw 'falló mapa_test' }
& build\mapa_test.exe > $null
if ($LASTEXITCODE -ne 0) { throw 'mapa_test devolvió error' }

Copy-Item (Join-Path $lib 'raylib.dll') build\ -Force -ErrorAction SilentlyContinue
Set-Location build
& .\juego.exe --captura ..\capturas\pixel.png
& .\juego.exe --captura ..\capturas\aula.png --pos 20 19
& .\juego.exe --captura ..\capturas\laboratorio.png --pos 20 7 --zoom 1.5
& .\juego.exe --captura ..\capturas\debug.png --debug --zoom 0.8
if ($LASTEXITCODE -ne 0) { throw 'falló alguna captura' }

$p = Start-Process .\juego.exe -PassThru
Start-Sleep 4
if ($p.HasExited) { throw 'el juego se cerró solo en el smoke test' }
Stop-Process -InputObject $p -Force
Write-Host 'check OK: build + mapa_test + 4 capturas + smoke test'
