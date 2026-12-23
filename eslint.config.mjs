import js from "@eslint/js";
import ts from "typescript-eslint";
import globals from "globals";
const config = [
  { ignores: ["dist/**"] },
  js.configs.recommended,
  {
    files: ["public/*.js"],
    languageOptions: { globals: { ...globals.browser, chrome: "readonly" } },
  },
  ...ts.configs.recommended,
  {
    files: ["**/*.mjs"],
    languageOptions: {
      globals: { ...globals.node, ...globals.browser, chrome: "readonly" },
    },
  },
];

export default config;
