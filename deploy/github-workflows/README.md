# GitHub Actions workflows, ready to switch on

GitHub only accepts files in `.github/workflows/` from a login with the `workflow` permission, which
the saved login here doesn't have yet. To switch these on, run once:

    ~/.local/bin/gh auth refresh -h github.com -s workflow

then move both files to `.github/workflows/` and push.

- `ci.yml`: builds and runs the unit, data and browser tests on every pull request and push to main.
- `pages.yml`: publishes the site (`sh deploy/pages.sh`) after every push to main.
