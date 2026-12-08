<#
Arma el AAB firmado para subir a Google Play (com.trucksimdash.app).

    powershell -ExecutionPolicy Bypass -File android-native\tools\armar_play.ps1

Firma con la clave de SUBIDA. Play guarda la clave de firma de la app (Firma de apps de Google
Play) y vuelve a firmar lo que le llega: la clave de subida solo dice que el AAB es tuyo, y si se
pierde, Play deja registrar otra. Por defecto es la misma de la beta (armar_beta.ps1), asi no hay
otra contrasena que cuidar. La contrasena se escribe aca: no se guarda ni se imprime.

Antes de cada subida: TD_VERSION_CODE mas alto que el de la ultima (Play rechaza uno repetido o
mas bajo), o los valores por defecto de app/build.gradle.kts subidos en un PR.
#>
param(
    [string]$Clave = (Join-Path $HOME "truckdash-beta.jks"),
    [string]$Alias = "beta"
)
$ErrorActionPreference = "Stop"
$raiz = Split-Path -Parent $PSScriptRoot

$jdk = @($env:JAVA_HOME, "D:\Program Files\Android\Android Studio\jbr", "C:\Program Files\Android\Android Studio\jbr") |
    Where-Object { $_ -and (Test-Path (Join-Path $_ "bin\keytool.exe")) } | Select-Object -First 1
if (-not $jdk) { throw "No encontre el JDK de Android Studio. Pone su carpeta jbr en JAVA_HOME." }
$env:JAVA_HOME = $jdk
# Un worktree no tiene local.properties: Gradle encuentra el SDK por ANDROID_HOME.
if (-not $env:ANDROID_HOME) { $env:ANDROID_HOME = Join-Path $env:LOCALAPPDATA "Android\Sdk" }
if (-not (Test-Path $Clave)) { throw "No esta la clave $Clave. Pasa otra con -Clave, o crea la de la beta con armar_beta.ps1." }

$habiaContrasena = [bool]$env:TD_KEYSTORE_PASSWORD
if (-not $habiaContrasena) {
    $segura = Read-Host "Contrasena de la clave de subida" -AsSecureString
    $puntero = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($segura)
    try { $env:TD_KEYSTORE_PASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($puntero) }
    finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($puntero) }
}

# Sin daemon: uno que queda andando se quedaria con la contrasena en el entorno. Sin TD_BETA: el
# id es el de Play.
Push-Location $raiz
try {
    Remove-Item Env:TD_BETA -ErrorAction SilentlyContinue
    $env:TD_KEYSTORE = $Clave
    $env:TD_KEY_ALIAS = $Alias
    $env:TD_KEY_PASSWORD = $env:TD_KEYSTORE_PASSWORD
    & .\gradlew.bat :app:bundleRelease --no-daemon --no-build-cache --console=plain
    if ($LASTEXITCODE -ne 0) { throw "La compilacion fallo." }
}
finally {
    Pop-Location
    Remove-Item Env:TD_KEYSTORE, Env:TD_KEY_ALIAS, Env:TD_KEY_PASSWORD -ErrorAction SilentlyContinue
    if (-not $habiaContrasena) { Remove-Item Env:TD_KEYSTORE_PASSWORD -ErrorAction SilentlyContinue }
}

$aab = Join-Path $raiz "app\build\outputs\bundle\release\app-release.aab"
$certificado = & (Join-Path $jdk "bin\keytool.exe") -printcert -jarfile $aab | Out-String
if ($LASTEXITCODE -ne 0 -or $certificado -notmatch "SHA256:" -or $certificado -match "Android Debug") {
    throw "El AAB no quedo firmado con la clave de subida."
}
$manifiesto = [xml](Get-Content (Join-Path $raiz "app\build\intermediates\merged_manifest\release\processReleaseMainManifest\AndroidManifest.xml") -Raw)
$paquete = $manifiesto.manifest.package
$ns = "http://schemas.android.com/apk/res/android"
$codigo = $manifiesto.manifest.GetAttribute("versionCode", $ns)
$version = $manifiesto.manifest.GetAttribute("versionName", $ns)
if ($paquete -ne "com.trucksimdash.app") { throw "El paquete es $paquete, no com.trucksimdash.app." }
$permisos = $manifiesto.manifest.'uses-permission' | ForEach-Object { $_.GetAttribute("name", $ns) }
if ($permisos -match "LOCATION") { throw "El AAB pide la ubicacion: algo la volvio a meter en el manifiesto." }

$play = Join-Path $raiz "app\build\play"
Remove-Item $play -Recurse -Force -ErrorAction SilentlyContinue
New-Item -ItemType Directory $play | Out-Null
$salida = Join-Path $play "TruckDash-$version-$codigo.aab"
Copy-Item $aab $salida

Write-Host ""
Write-Host "AAB para Play listo: $salida" -ForegroundColor Green
Write-Host ("  {0}  version {1} ({2})  {3:N1} MB" -f $paquete, $version, $codigo, ((Get-Item $salida).Length / 1MB))
$certificado -split "`n" | Where-Object { $_ -match "(Owner|SHA256):" } | ForEach-Object { Write-Host ("  " + $_.Trim()) }
Write-Host "  El mapeo de R8 va adentro del AAB: Play lo usa solo para leer los cierres."
