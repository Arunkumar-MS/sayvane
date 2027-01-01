<#
.SYNOPSIS
  Packs a finished Windows build as an MSIX for the Microsoft Store.

  Microsoft signs Store apps after review, so they install on PCs where Smart App Control
  or SmartScreen blocks the unsigned installer. The .msix made here is unsigned: upload it
  to Partner Center, it cannot be installed directly.

  IdentityName, Publisher and PublisherName must match Partner Center exactly
  (Product management > Product identity).
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory)][ValidateSet("x64", "x86", "arm64")][string]$Arch,
    [Parameter(Mandatory)][string]$AppDir,
    [Parameter(Mandatory)][string]$Version,
    [Parameter(Mandatory)][string]$IdentityName,
    [Parameter(Mandatory)][string]$Publisher,
    [Parameter(Mandatory)][string]$PublisherName,
    [Parameter(Mandatory)][string]$Out
)

$ErrorActionPreference = "Stop"
Set-StrictMode -Version Latest

$Root = Resolve-Path (Join-Path $PSScriptRoot "..")
$Brand = Get-Content (Join-Path $Root "branding/brand.json") -Raw | ConvertFrom-Json

# The Store needs four numbers, does not accept 0 as the first and keeps the last for
# itself. 0.1.5 becomes 1.1.5.0, and 1.0.0 will become 2.0.0.0, so versions only go up.
$v = [version]$Version
$StoreVersion = "{0}.{1}.{2}.0" -f ($v.Major + 1), $v.Minor, $v.Build

$Stage = Join-Path ([System.IO.Path]::GetTempPath()) "sayvane-msix-$Arch"
if (Test-Path $Stage) { Remove-Item $Stage -Recurse -Force }
$Assets = New-Item -ItemType Directory -Force (Join-Path $Stage "Assets")

foreach ($exe in "sayvane.exe", "sayvane-speech.exe") {
    Copy-Item (Join-Path $AppDir $exe) $Stage
}
Copy-Item (Join-Path $Root "THIRD_PARTY_NOTICES.md") $Stage
Copy-Item (Join-Path $Root "third_party/tinyasr/LICENSE") (Join-Path $Stage "TINYASR_LICENSE.txt")
foreach ($logo in "StoreLogo", "Square44x44Logo", "Square150x150Logo") {
    Copy-Item (Join-Path $Root "src-tauri/icons/$logo.png") $Assets
}

function Escape([string]$s) { [System.Security.SecurityElement]::Escape($s) }
$Name = Escape $Brand.displayName
@"
<?xml version="1.0" encoding="utf-8"?>
<Package xmlns="http://schemas.microsoft.com/appx/manifest/foundation/windows10"
         xmlns:uap="http://schemas.microsoft.com/appx/manifest/uap/windows10"
         xmlns:rescap="http://schemas.microsoft.com/appx/manifest/foundation/windows10/restrictedcapabilities"
         IgnorableNamespaces="uap rescap">
  <Identity Name="$(Escape $IdentityName)" Publisher="$(Escape $Publisher)" Version="$StoreVersion" ProcessorArchitecture="$Arch" />
  <Properties>
    <DisplayName>$Name</DisplayName>
    <PublisherDisplayName>$(Escape $PublisherName)</PublisherDisplayName>
    <Logo>Assets\StoreLogo.png</Logo>
  </Properties>
  <Dependencies>
    <TargetDeviceFamily Name="Windows.Desktop" MinVersion="10.0.19045.0" MaxVersionTested="10.0.26100.0" />
  </Dependencies>
  <Resources>
    <Resource Language="en-us" />
  </Resources>
  <Applications>
    <Application Id="Sayvane" Executable="sayvane.exe" EntryPoint="Windows.FullTrustApplication">
      <uap:VisualElements DisplayName="$Name" Description="$(Escape $Brand.tagline)" BackgroundColor="transparent"
                          Square150x150Logo="Assets\Square150x150Logo.png" Square44x44Logo="Assets\Square44x44Logo.png" />
    </Application>
  </Applications>
  <Capabilities>
    <Capability Name="internetClient" />
    <rescap:Capability Name="runFullTrust" />
    <DeviceCapability Name="microphone" />
  </Capabilities>
</Package>
"@ | Set-Content (Join-Path $Stage "AppxManifest.xml") -Encoding utf8

# makeappx ships with the Windows SDK. Any architecture that runs here will do.
$HostArch = if ($env:PROCESSOR_ARCHITECTURE -eq "ARM64") { "arm64" } else { "x64" }
$MakeAppx = Get-ChildItem "${env:ProgramFiles(x86)}\Windows Kits\10\bin\*\$HostArch\makeappx.exe" |
    Sort-Object FullName | Select-Object -Last 1
if (-not $MakeAppx) { throw "makeappx.exe not found. Install the Windows 10 or 11 SDK." }

New-Item -ItemType Directory -Force (Split-Path $Out) | Out-Null
& $MakeAppx.FullName pack /o /d $Stage /p $Out
if ($LASTEXITCODE -ne 0) { throw "makeappx failed." }
Write-Host "Store package: $Out ($StoreVersion, $Arch)"
