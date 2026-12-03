#!/usr/bin/env bash
# Downloads every image and logo from the Figma file into ./assets.
# Figma's asset links are temporary: run this within 7 days (before ~Dec 6, 2026).
# If they've expired, re-export the images from Figma using the same file names.
set -e
cd "$(dirname "$0")"
get() { echo "→ $2"; curl -fsSL "$1" -o "$2"; }
F=https://www.figma.com/api/mcp/asset


# Home
get $F/29c2830d-4b0e-4362-920b-570da696686a.png assets/home/project-elimar.png


# Lab Nutrition (most images already included in assets/lab/)

# Integra Retail: images already included in assets/integra/

echo "Done. Open index.html."
