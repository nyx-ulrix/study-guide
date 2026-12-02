# Link this repo's skill folder into Claude Code's personal skills, so edits here apply immediately.
$target = Join-Path $PSScriptRoot 'skill'
$link = Join-Path $HOME '.claude\skills\lecture-study-game'
New-Item -ItemType Directory -Force (Split-Path $link) | Out-Null
if (Test-Path $link) {
  if ((Get-Item $link).LinkType -eq 'Junction') { Write-Host "Already linked: $link -> $((Get-Item $link).Target)"; exit 0 }
  Write-Error "$link already exists and is not a link. Move it away first."; exit 1
}
New-Item -ItemType Junction -Path $link -Target $target | Out-Null
Write-Host "Linked $link -> $target"
