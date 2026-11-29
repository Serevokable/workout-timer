#!/bin/sh
# Rebuilds index.html (full page for GitHub Pages) from src/app.html, and default-workout.js from tests/mobility.txt.
# After changing any app file, bump VERSION in sw.js so phones pick up the update.
set -e
cd "$(dirname "$0")"
node -e "const fs=require('fs');fs.writeFileSync('default-workout.js','/* Built-in workout: the spec appendix. Regenerate with build.sh. */\nwindow.DEFAULT_WORKOUT = '+JSON.stringify(fs.readFileSync('tests/mobility.txt','utf8'))+';\n')"
{
  echo '<!doctype html><html lang="en"><head><meta charset="utf-8">'
  echo '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">'
  echo '<meta name="theme-color" content="#0e1113"><link rel="manifest" href="manifest.webmanifest">'
  echo '<link rel="icon" href="icon.svg"><link rel="apple-touch-icon" href="icon-192.png">'
  echo '<style>[hidden]{display:none!important}body{margin:0}:root{padding-top:env(safe-area-inset-top,0px);padding-bottom:env(safe-area-inset-bottom,0px)}</style>'
  sed -n '/<title>/p' src/app.html
  echo '</head><body>'
  grep -v '<title>' src/app.html
  echo '</body></html>'
} > index.html
echo "index.html rebuilt"
