import js from "@eslint/js";
import ts from "typescript-eslint";
import globals from "globals";
const config = [
  { ignores: ["dist/**"] },
  js.configs.recommended,
  ...ts.configs.recommended,
  {
    files: ["**/*.mjs"],
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
  },
];

export default config;
