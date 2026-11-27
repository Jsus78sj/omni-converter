import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';
import { textDemoHandler } from './handlers/demo/textDemoHandler';
import { registerConverter } from './core/graph/registry';
import { registerImageHandlers } from './handlers/image';
import { registerDataHandlers } from './handlers/data';
import { registerDocumentHandlers } from './handlers/document';
import { registerSlideHandlers } from './handlers/slides';

// المحوّل التجريبي للمرحلة 0 (txt/md ↔ html): يثبت عمل النواة كاملة على الجهاز
registerConverter(textDemoHandler);
// محركات المرحلة 1: الصور النقطية + SVG + دمج PDF + تصيير PDF
registerImageHandlers();
// محركات المرحلة 2: محور الجداول والبيانات (XLSX/ODS/CSV/JSON/XML)
registerDataHandlers();
// محرك المرحلة 3: محور المستندات والجسر العربي (9×8 مسارات)
registerDocumentHandlers();
// محركات المرحلة 4: محور الشرائح + الشبكة الكاملة بين المحاور
registerSlideHandlers();

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
