#!/bin/sh
# Publish the site to GitHub Pages: https://tomb655.github.io/mountain-map/
# Builds with the /mountain-map/ base path and force-pushes the result as the single commit of the
# gh-pages branch (so old builds of the 40 MB of data don't pile up in history).
# Run from the repo root on an up-to-date main:  npm run deploy
set -e
REPO_URL=${DEPLOY_REPO_URL:-$(git remote get-url origin)} # CI passes a URL with its token
SHA=$(git rev-parse --short HEAD)
npm run build -- --base=/mountain-map/
node deploy/pages.mjs dist https://tomb655.github.io/mountain-map/ # a page per peak and country, and sitemap.xml
touch dist/.nojekyll # serve files as they are, without Jekyll
cd dist
rm -rf .git
git init -q -b gh-pages
git add -A
git -c user.name="$(git -C .. log -1 --format=%an)" -c user.email="$(git -C .. log -1 --format=%ae)" commit -q -m "Deploy $SHA"
# A large buffer lets git resend the upload with your login if GitHub asks for it (else HTTP 401).
git -c http.postBuffer=524288000 push -q -f "$REPO_URL" gh-pages
rm -rf .git
echo "Published $SHA to gh-pages. GitHub takes a minute or two to update the site."
