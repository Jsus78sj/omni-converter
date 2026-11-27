package com.omniconverter.app;

import android.annotation.SuppressLint;
import android.content.Context;
import android.print.OmniPdfWriter;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.util.Base64;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.FileInputStream;

/**
 * الجسر العربي الأصلي (المرحلة 3): توليد PDF من HTML عبر WebView بلا حوار طباعة.
 *
 * آلية العمل:
 * 1) يحمّل WebView النص HTML (محرك النص النظامي يشكّل العربية ويرسم الاتجاه RTL كاملاً).
 * 2) عند اكتمال التحميل يُستخدم PrintDocumentAdapter الخاص بالصفحة عبر المساعد
 *    android.print.OmniPdfWriter (Layout ثم Write إلى ملف في كاش التطبيق) —
 *    بمعزل تام عن نظام الطباعة ولا حوار يظهر.
 * 3) يُعاد الملف إلى JS بصيغة base64 مع مساره المطلق.
 * لا يحتاج أي صلاحيات: الكاش خاص بالتطبيق.
 */
@CapacitorPlugin(name = "WebViewPdf")
public class WebViewPdfPlugin extends Plugin {

    /** إبقاء مرجع قوي للـ WebView حتى انتهاء الكتابة (يمنع جمعه من الذاكرة) */
    private WebView activeWebView;

    @PluginMethod
    public void generate(final PluginCall call) {
        final String html = call.getString("html");
        if (html == null || html.isEmpty()) {
            call.reject("HTML فارغ");
            return;
        }
        String fileName = call.getString("fileName");
        final String safeName = (fileName == null || fileName.isEmpty() ? "omni.pdf" : fileName)
                .replaceAll("[^a-zA-Z0-9._-]", "_");
        // يجب إنشاء WebView وطباعته على خيط الواجهة
        getActivity().runOnUiThread(new Runnable() {
            @Override
            public void run() {
                renderToPdf(call, html, safeName);
            }
        });
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void renderToPdf(final PluginCall call, final String html, final String fileName) {
        try {
            final Context context = getContext();
            final WebView webView = new WebView(context);
            activeWebView = webView;
            // محتوى ثابت بلا برمجة؛ التكبير البصري غير مطلوب لأن الطباعة تتعامل بالكثافة الأصلية
            webView.getSettings().setLoadWithOverviewMode(true);
            webView.getSettings().setUseWideViewPort(true);
            // تثبيت العميل قبل بدء التحميل حتى لا يفوتنا onPageFinished
            webView.setWebViewClient(new WebViewClient() {
                private boolean started = false;

                @Override
                public void onPageFinished(WebView view, String url) {
                    if (started) return; // قد يُستدعى أكثر من مرة
                    started = true;
                    try {
                        File outFile = new File(context.getCacheDir(), fileName);
                        PrintAttributes attributes = new PrintAttributes.Builder()
                                .setMediaSize(PrintAttributes.MediaSize.ISO_A4)
                                .setResolution(new PrintAttributes.Resolution("pdf", "pdf", 300, 300))
                                .setColorMode(PrintAttributes.COLOR_MODE_COLOR)
                                .setMinMargins(PrintAttributes.Margins.NO_MARGINS)
                                .build();
                        PrintDocumentAdapter webAdapter = view.createPrintDocumentAdapter(fileName);
                        writeAdapterToFile(webAdapter, attributes, outFile, call);
                    } catch (Exception e) {
                        releaseWebView();
                        call.reject("فشل بدء توليد PDF: " + e.getMessage());
                    }
                }
            });
            webView.loadDataWithBaseURL(null, html, "text/html", "utf-8", null);
        } catch (Exception e) {
            releaseWebView();
            call.reject("فشل إنشاء WebView: " + e.getMessage());
        }
    }

    /** تخطيط ثم كتابة مخرجات المحوّل إلى ملف عبر المساعد داخل حزمة android.print */
    private void writeAdapterToFile(
            final PrintDocumentAdapter adapter,
            final PrintAttributes attributes,
            final File outFile,
            final PluginCall call) {
        OmniPdfWriter.write(adapter, attributes, outFile, new OmniPdfWriter.Listener() {
            @Override
            public void onSuccess() {
                try {
                    byte[] bytes = readAll(outFile);
                    JSObject result = new JSObject();
                    result.put("base64", Base64.encodeToString(bytes, Base64.NO_WRAP));
                    result.put("path", outFile.getAbsolutePath());
                    call.resolve(result);
                } catch (Exception e) {
                    call.reject("فشل قراءة ملف PDF الناتج: " + e.getMessage());
                } finally {
                    releaseWebView();
                }
            }

            @Override
            public void onError(String message) {
                releaseWebView();
                call.reject(message);
            }
        });
    }

    /** تحرير الـ WebView بعد انتهاء العملية (على خيط الواجهة) */
    private void releaseWebView() {
        final WebView view = activeWebView;
        activeWebView = null;
        if (view != null) {
            try {
                view.destroy();
            } catch (Exception ignored) {
                // تحرير أفضل جهد
            }
        }
    }

    /** قراءة كاملة للملف الناتج */
    private static byte[] readAll(File file) throws Exception {
        FileInputStream in = new FileInputStream(file);
        try {
            byte[] buffer = new byte[(int) file.length()];
            int offset = 0;
            while (offset < buffer.length) {
                int read = in.read(buffer, offset, buffer.length - offset);
                if (read < 0) break;
                offset += read;
            }
            return buffer;
        } finally {
            in.close();
        }
    }
}
