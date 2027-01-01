// Lets Node run the site's TypeScript modules directly: source imports are written for Vite
// ("./util"), so try "./util.ts" when a relative import has no extension. No packages needed.
export async function resolve(specifier, context, next) {
  if (/^\.{1,2}\//.test(specifier) && !/\.[cm]?[jt]s$/.test(specifier)) {
    try {
      return await next(`${specifier}.ts`, context);
    } catch {
      /* fall through */
    }
  }
  return next(specifier, context);
}
