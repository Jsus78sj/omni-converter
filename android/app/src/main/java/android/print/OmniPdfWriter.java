package android.print;

import android.os.CancellationSignal;
import android.os.ParcelFileDescriptor;

import java.io.File;

/**
 * مساعد كتابة PDF من PrintDocumentAdapter (المرحلة 3).
 *
 * لماذا هذا الصف داخل الحزمة android.print؟
 * منشئا PrintDocumentAdapter.LayoutResultCallback و WriteResultCallback
 * مخفيان (package-private) في إطار أندرويد، فلا يمكن توريثهما من حزمة التطبيق
 * (خطأ تجميع: "constructor is not public"). الحل المعتمد: صف مساعد داخل
 * الحزمة android.print نفسها يكشف واجهة عامة بسيطة للإضافة.
 */
public final class OmniPdfWriter {

    /** نتيجة الكتابة (تُستدعى على خيط الواجهة) */
    public interface Listener {
        void onSuccess();

        void onError(String message);
    }

    private OmniPdfWriter() {
    }

    /** تخطيط ثم كتابة مخرجات المحوّل إلى ملف PDF مباشرة بلا حوار طباعة */
    public static void write(
            final PrintDocumentAdapter adapter,
            final PrintAttributes attributes,
            final File outFile,
            final Listener listener) {
        final ParcelFileDescriptor fd;
        try {
            fd = ParcelFileDescriptor.open(
                    outFile,
                    ParcelFileDescriptor.MODE_CREATE
                            | ParcelFileDescriptor.MODE_TRUNCATE
                            | ParcelFileDescriptor.MODE_WRITE_ONLY);
        } catch (Exception e) {
            listener.onError("فشل فتح ملف الإخراج: " + e.getMessage());
            return;
        }

        adapter.onLayout(
                null,
                attributes,
                new CancellationSignal(),
                new PrintDocumentAdapter.LayoutResultCallback() {
                    @Override
                    public void onLayoutFinished(PrintDocumentInfo info, boolean changed) {
                        adapter.onWrite(
                                new PageRange[]{PageRange.ALL_PAGES},
                                fd,
                                new CancellationSignal(),
                                new PrintDocumentAdapter.WriteResultCallback() {
                                    @Override
                                    public void onWriteFinished(PageRange[] pages) {
                                        closeQuietly(fd);
                                        listener.onSuccess();
                                    }

                                    @Override
                                    public void onWriteFailed(CharSequence error) {
                                        closeQuietly(fd);
                                        listener.onError("فشل كتابة PDF: " + error);
                                    }

                                    @Override
                                    public void onWriteCancelled() {
                                        closeQuietly(fd);
                                        listener.onError("أُلغيت كتابة PDF");
                                    }
                                });
                    }

                    @Override
                    public void onLayoutFailed(CharSequence error) {
                        closeQuietly(fd);
                        listener.onError("فشل تخطيط PDF: " + error);
                    }

                    @Override
                    public void onLayoutCancelled() {
                        closeQuietly(fd);
                        listener.onError("أُلغي تخطيط PDF");
                    }
                },
                null);
    }

    private static void closeQuietly(ParcelFileDescriptor fd) {
        try {
            fd.close();
        } catch (Exception ignored) {
            // الإغلاق المتكرر أو المتأخر غير مؤثر
        }
    }
}
