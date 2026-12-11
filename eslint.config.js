// lint の基本の設定。eslint の推奨と、TypeScript の推奨だけを入れる。
import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['dist/', '.eval/'] },
  js.configs.recommended,
  tseslint.configs.recommended,
  {
    // Node で動くスクリプト。control-dashboard.mjs は、ブラウザの中で動かすコードも含む。
    files: ['**/*.{js,mjs}'],
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
  },
  { rules: { 'no-empty': ['error', { allowEmptyCatch: true }] } },
);
