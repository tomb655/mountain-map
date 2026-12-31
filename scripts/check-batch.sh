#!/usr/bin/env bash
# Rebuild GB and validate, hiding the expected warnings about empty fields and undrafted mountains.
set -e
cd "$(dirname "$0")/.."
node scripts/build-country.js "${1:-GB}" | tail -1
node scripts/validate.js "${1:-GB}" | grep -v -E 'is empty"?$|is empty$|have no descriptive content yet' || true
