// Node's TypeScript type stripping does not resolve extensionless relative
// imports the way Vite does ("../components/honors/badgeArtwork"), so importing
// src/honors/api.ts directly in a test fails before any test runs. Map such
// specifiers to the .ts / .tsx file that exists.
import { existsSync } from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";

registerHooks({
  resolve(specifier, context, nextResolve) {
    const parent = context.parentURL;
    if (specifier.startsWith(".") && parent?.startsWith("file:") && !/\.[a-z]+$/i.test(specifier)) {
      for (const extension of [".ts", ".tsx"]) {
        const candidate = new URL(specifier + extension, parent).href;
        if (existsSync(fileURLToPath(candidate))) return nextResolve(candidate, context);
      }
    }
    return nextResolve(specifier, context);
  },
});
