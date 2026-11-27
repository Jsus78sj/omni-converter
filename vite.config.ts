import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// إعداد Vite لتطبيق أومني كونفرتر
// base: './' ضروري لعمل الأصول داخل WebView أندرويد بمسارات نسبية
export default defineConfig({
  base: './',
  plugins: [react()],
  build: {
    outDir: 'dist',
    // pdfjs v6 يستخدم صياغات ES2022 (خصائص خاصة وأعضاء ثابتة)
    target: 'es2022',
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
});
