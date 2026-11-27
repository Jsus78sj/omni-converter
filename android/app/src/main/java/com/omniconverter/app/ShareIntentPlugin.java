package com.omniconverter.app;

import android.content.Context;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.provider.OpenableColumns;

import androidx.core.content.IntentCompat;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONArray;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.ArrayList;

/**
 * إضافة أصلية لاستقبال الملفات من قائمة المشاركة في أندرويد (المرحلة 0).
 *
 * آلية العمل:
 * 1) يستقبل MainActivity نوايا ACTION_SEND / ACTION_SEND_MULTIPLE ويستدعي handleIntent.
 * 2) تُنسخ تدفقات الملفات المشتركة (content://) إلى كاش التطبيق بأسمائها الأصلية.
 * 3) تُسلَّم إلى JS عبر حدث shareReceived أثناء عمل التطبيق،
 *    أو عبر getInitialShare إن وصل الملف قبل جهوز واجهة الويب (إقلاع بارد).
 * لا تحتاج صلاحيات تخزين: المشاركة تمنح Uri مؤقتاً عبر ContentResolver.
 */
@CapacitorPlugin(name = "ShareIntent")
public class ShareIntentPlugin extends Plugin {

    /** آخر مشاركة وصلت قبل جهوز JS — تُقرأ مرة واحدة ثم تُفرَّغ */
    private static JSObject pendingShare = null;
    private static ShareIntentPlugin instance = null;

    @Override
    public void load() {
        instance = this;
    }

    @PluginMethod
    public void getInitialShare(PluginCall call) {
        if (pendingShare != null) {
            call.resolve(pendingShare);
            pendingShare = null;
        } else {
            call.resolve(new JSObject());
        }
    }

    /** استخراج الملفات من نية مشاركة ونسخها إلى كاش التطبيق ثم إشعار واجهة الويب */
    static void handleIntent(Context context, Intent intent) {
        if (intent == null || intent.getAction() == null) return;
        String action = intent.getAction();
        boolean isSend = Intent.ACTION_SEND.equals(action);
        boolean isSendMultiple = Intent.ACTION_SEND_MULTIPLE.equals(action);
        if (!isSend && !isSendMultiple) return;

        String intentType = intent.getType() == null ? "*/*" : intent.getType();
        ArrayList<Uri> uris = new ArrayList<>();
        if (isSend) {
            Uri single = IntentCompat.getParcelableExtra(intent, Intent.EXTRA_STREAM, Uri.class);
            if (single != null) uris.add(single);
        } else {
            ArrayList<Uri> list = intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM);
            if (list != null) uris.addAll(list);
        }
        if (uris.isEmpty()) return;

        JSONArray files = new JSONArray();
        int index = 0;
        for (Uri uri : uris) {
            try {
                String name = queryDisplayName(context, uri, index);
                File cacheFile = new File(context.getCacheDir(), sanitize(name));
                try (InputStream in = context.getContentResolver().openInputStream(uri);
                     OutputStream out = new FileOutputStream(cacheFile)) {
                    if (in == null) continue;
                    byte[] buffer = new byte[8192];
                    int read;
                    while ((read = in.read(buffer)) > 0) {
                        out.write(buffer, 0, read);
                    }
                }
                String mime = context.getContentResolver().getType(uri);
                if (mime == null) mime = intentType;

                JSObject file = new JSObject();
                file.put("name", sanitize(name));
                file.put("path", cacheFile.getName());
                file.put("mime", mime);
                files.put(file);
                index++;
            } catch (Exception e) {
                // ملف واحد فاشل لا يجب أن يُسقط المشاركة كلها
            }
        }
        if (files.length() == 0) return;

        JSObject payload = new JSObject();
        payload.put("files", files);
        pendingShare = payload;
        if (instance != null) {
            instance.notifyListeners("shareReceived", payload, false);
        }
    }

    /** جلب الاسم المعروض للملف المشترك مع بديل آمن عند التعذر */
    private static String queryDisplayName(Context context, Uri uri, int fallbackIndex) {
        try (Cursor cursor = context.getContentResolver().query(uri, null, null, null, null)) {
            if (cursor != null && cursor.moveToFirst()) {
                int idx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                if (idx >= 0) {
                    String name = cursor.getString(idx);
                    if (name != null && !name.isEmpty()) return name;
                }
            }
        } catch (Exception ignored) {
            // بعض المزودين لا يدعمون الاستعلام — نكمل بالبديل
        }
        String last = uri.getLastPathSegment();
        return (last == null || last.isEmpty()) ? "shared_" + fallbackIndex : last;
    }

    /** تعقيم اسم الملف قبل كتابته في الكاش */
    private static String sanitize(String name) {
        String clean = name.replaceAll("[/\\\\\u0000]", "_").trim();
        return clean.isEmpty() ? "shared_file" : clean;
    }
}
