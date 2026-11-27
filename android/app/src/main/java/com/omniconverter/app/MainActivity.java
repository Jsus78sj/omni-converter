package com.omniconverter.app;

import android.content.Intent;
import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

/**
 * النشاط الرئيسي: تسجيل الإضافات الأصلية وتمرير نوايا المشاركة (Share Intent).
 * المرحلة 0: ShareIntentPlugin — استقبال الملفات من قائمة المشاركة.
 * المرحلة 3: ستُسجَّل هنا أيضاً WebViewPdfPlugin (طباعة HTML العربي إلى PDF).
 */
public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // يجب التسجيل قبل super.onCreate لتحميل الإضافة مع جسر Capacitor
        registerPlugin(ShareIntentPlugin.class);
        // الجسر العربي: HTML → PDF عبر WebView (المرحلة 3)
        registerPlugin(WebViewPdfPlugin.class);
        super.onCreate(savedInstanceState);
        // ملف وصل عند إقلاع التطبيق مباشرة عبر «مشاركة»
        ShareIntentPlugin.handleIntent(this, getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        // ملف مشترك أثناء عمل التطبيق في الخلفية
        ShareIntentPlugin.handleIntent(this, intent);
    }
}
