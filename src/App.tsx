import ConvertHome from './ui/screens/ConvertHome';

/** التطبيق في المرحلة 4: محاور الصور والجداول والمستندات والشرائح — الشبكة كاملة */
export default function App() {
  return (
    <div className="flex min-h-dvh flex-col bg-gradient-to-b from-slate-950 via-slate-950 to-indigo-950/40">
      <main className="mx-auto w-full max-w-2xl flex-1 px-4 pb-10 pt-6 sm:px-6">
        <ConvertHome />
      </main>
      <footer className="border-t border-slate-800/80 py-4 text-center text-xs text-slate-500">
        أومني كونفرتر — المرحلة 4 (الشرائح والشبكة الكاملة بين المحاور) · يعمل محلياً 100٪ دون إنترنت
      </footer>
    </div>
  );
}
