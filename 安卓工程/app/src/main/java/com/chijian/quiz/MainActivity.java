package com.chijian.quiz;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.SystemClock;
import android.provider.MediaStore;
import android.util.Log;
import android.view.View;
import android.view.Window;
import android.webkit.ConsoleMessage;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * 齿间刷题 · 安卓端主界面。
 *
 * 纯原生 WebView 壳：网页资源全部打包在 assets/www 下，通过
 * https://appassets.androidplatform.net/assets/... 虚拟域名 + shouldInterceptRequest
 * 从 AssetManager 读取（不使用 file://），因此无需 INTERNET 权限，完全离线可用。
 */
public class MainActivity extends Activity {

    private static final String TAG = "ChijianQuiz";

    /** 与 versionName 保持一致，JS 桥 AndroidApp.getVersion() 返回该值。 */
    private static final String VERSION = "1.0.0";

    private static final String APP_HOST = "appassets.androidplatform.net";
    private static final String START_URL = "https://appassets.androidplatform.net/assets/www/index.html";
    private static final String ASSET_PATH_PREFIX = "/assets/";

    private static final String EXPORT_DIR_NAME = "齿间刷题";
    private static final String DEFAULT_EXPORT_NAME = "齿间刷题-学习数据.json";

    private static final int REQ_FILE_CHOOSER = 1001;
    private static final long EXIT_WINDOW_MS = 2000L;

    private static final int PAGE_BG_COLOR = 0xFFF4F7F9;
    private static final int BRAND_COLOR = 0xFF0F766E;

    private WebView webView;
    private ValueCallback<Uri[]> filePathCallback;
    private long lastBackPressedAt = 0L;
    private boolean debuggable = false;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        debuggable = (getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0;

        configureWindow();

        webView = new WebView(this);
        webView.setBackgroundColor(PAGE_BG_COLOR);
        configureWebView(webView);
        setContentView(webView);

        if (savedInstanceState == null || webView.restoreState(savedInstanceState) == null) {
            webView.loadUrl(START_URL);
        }
    }

    /* ------------------------------------------------------------------ *
     * 窗口：状态栏 #0f766e + 浅色（白色）图标
     * ------------------------------------------------------------------ */

    @SuppressWarnings("deprecation")
    private void configureWindow() {
        Window window = getWindow();
        window.setStatusBarColor(BRAND_COLOR);
        window.setNavigationBarColor(BRAND_COLOR);

        View decor = window.getDecorView();
        int flags = decor.getSystemUiVisibility();
        // 去掉 LIGHT_STATUS_BAR / LIGHT_NAVIGATION_BAR：深色底 → 图标为浅色（白色）
        flags &= ~View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            flags &= ~View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
        }
        decor.setSystemUiVisibility(flags);
    }

    /* ------------------------------------------------------------------ *
     * WebView 配置：JS / DOM storage / 本地 assets 拦截 / 文件选择 / JS 桥
     * ------------------------------------------------------------------ */

    @SuppressLint("SetJavaScriptEnabled")
    @SuppressWarnings("deprecation")
    private void configureWebView(final WebView view) {
        WebSettings settings = view.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);      // localStorage（学习数据）必须可用
        settings.setDatabaseEnabled(true);
        settings.setAllowFileAccess(false);       // 不使用 file://
        settings.setAllowContentAccess(true);     // 文件选择器返回 content:// 时需要
        settings.setGeolocationEnabled(false);
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);
        settings.setUseWideViewPort(true);
        settings.setLoadWithOverviewMode(true);
        settings.setTextZoom(100);
        settings.setMediaPlaybackRequiresUserGesture(true);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setUserAgentString(settings.getUserAgentString() + " ChijianQuizAndroid/" + VERSION);

        // WebView 调试仅 debuggable 包开启
        if (debuggable) {
            WebView.setWebContentsDebuggingEnabled(true);
        }

        view.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest request) {
                if (request == null || request.getUrl() == null) {
                    return null;
                }
                return interceptAssetRequest(request.getUrl());
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest request) {
                Uri uri = request == null ? null : request.getUrl();
                if (uri == null) {
                    return false;
                }
                String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase(Locale.ROOT);
                if ("https".equals(scheme) && APP_HOST.equalsIgnoreCase(uri.getHost())) {
                    return false; // 站内页面，WebView 内加载
                }
                return true; // 离线应用：非站内链接一律不加载，也不启动外部浏览器
            }

            @Override
            public void onReceivedError(WebView v, WebResourceRequest request, WebResourceError error) {
                Log.w(TAG, "onReceivedError " + (request == null ? "" : request.getUrl())
                        + " : " + (error == null ? "" : error.getDescription()));
            }
        });

        view.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> callback, FileChooserParams params) {
                // 新请求到来前，先取消未完成的旧回调，避免 WebView 永久等待
                if (filePathCallback != null) {
                    filePathCallback.onReceiveValue(null);
                    filePathCallback = null;
                }
                filePathCallback = callback;
                try {
                    startActivityForResult(buildFileChooserIntent(params), REQ_FILE_CHOOSER);
                    return true;
                } catch (ActivityNotFoundException e) {
                    filePathCallback = null;
                    callback.onReceiveValue(null);
                    showToast("没有可用的文件选择器");
                    return false;
                }
            }

            @Override
            public boolean onConsoleMessage(ConsoleMessage cm) {
                if (debuggable && cm != null) {
                    Log.d(TAG, "console[" + cm.messageLevel() + "] " + cm.message()
                            + " (" + cm.sourceId() + ":" + cm.lineNumber() + ")");
                }
                return true;
            }
        });

        view.addJavascriptInterface(new AndroidAppBridge(), "AndroidApp");
    }

    /* ------------------------------------------------------------------ *
     * assets 映射：/assets/xxx → AssetManager.open("xxx")（AssetManager 路径不含 assets/ 前缀）
     * ------------------------------------------------------------------ */

    private WebResourceResponse interceptAssetRequest(Uri uri) {
        if (!"https".equalsIgnoreCase(uri.getScheme()) || !APP_HOST.equalsIgnoreCase(uri.getHost())) {
            return null;
        }
        String path = uri.getPath();
        if (path == null || !path.startsWith(ASSET_PATH_PREFIX)) {
            return textResponse(404, "Not Found", "not found: " + path);
        }
        // AssetManager 的路径不含 "assets/" 前缀：/assets/www/index.html → "www/index.html"
        String assetPath = path.substring(ASSET_PATH_PREFIX.length());
        try {
            InputStream input = getAssets().open(assetPath);
            String mime = mimeTypeFor(assetPath);
            Map<String, String> headers = new HashMap<>();
            headers.put("Cache-Control", "no-cache, no-store, must-revalidate");
            return new WebResourceResponse(mime, isTextual(mime) ? "utf-8" : null, 200, "OK", headers, input);
        } catch (IOException e) {
            Log.w(TAG, "asset not found: " + assetPath);
            return textResponse(404, "Not Found", "asset not found: " + assetPath);
        }
    }

    private static WebResourceResponse textResponse(int status, String reason, String body) {
        Map<String, String> headers = new HashMap<>();
        headers.put("Cache-Control", "no-store");
        return new WebResourceResponse("text/plain", "utf-8", status, reason, headers,
                new ByteArrayInputStream(body.getBytes(StandardCharsets.UTF_8)));
    }

    private static String mimeTypeFor(String path) {
        int dot = path.lastIndexOf('.');
        String ext = dot >= 0 ? path.substring(dot + 1).toLowerCase(Locale.ROOT) : "";
        switch (ext) {
            case "html":
            case "htm":
                return "text/html";
            case "js":
            case "mjs":
                return "application/javascript";
            case "css":
                return "text/css";
            case "json":
                return "application/json";
            case "svg":
                return "image/svg+xml";
            case "png":
                return "image/png";
            case "jpg":
            case "jpeg":
                return "image/jpeg";
            case "gif":
                return "image/gif";
            case "webp":
                return "image/webp";
            case "ico":
                return "image/x-icon";
            case "woff":
                return "font/woff";
            case "woff2":
                return "font/woff2";
            case "ttf":
                return "font/ttf";
            case "txt":
                return "text/plain";
            case "map":
                return "application/json";
            default:
                return "application/octet-stream";
        }
    }

    private static boolean isTextual(String mime) {
        return mime.startsWith("text/")
                || "application/javascript".equals(mime)
                || "application/json".equals(mime)
                || "image/svg+xml".equals(mime);
    }

    /* ------------------------------------------------------------------ *
     * 文件选择：ACTION_GET_CONTENT（application/json 与通配类型）
     * ------------------------------------------------------------------ */

    private Intent buildFileChooserIntent(WebChromeClient.FileChooserParams params) {
        Intent intent = new Intent(Intent.ACTION_GET_CONTENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType("*/*");

        List<String> mimes = new ArrayList<>();
        mimes.add("application/json");
        if (params != null) {
            String[] accept = params.getAcceptTypes();
            if (accept != null) {
                for (String a : accept) {
                    if (a == null) {
                        continue;
                    }
                    String t = a.trim().toLowerCase(Locale.ROOT);
                    if (t.contains("/") && !mimes.contains(t)) {
                        mimes.add(t);
                    }
                }
            }
        }
        if (!mimes.contains("*/*")) {
            mimes.add("*/*");
        }
        intent.putExtra(Intent.EXTRA_MIME_TYPES, mimes.toArray(new String[0]));

        if (params != null && params.getMode() == WebChromeClient.FileChooserParams.MODE_OPEN_MULTIPLE) {
            intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
        }
        return intent;
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode == REQ_FILE_CHOOSER) {
            if (filePathCallback == null) {
                super.onActivityResult(requestCode, resultCode, data);
                return;
            }
            Uri[] results = null;
            if (resultCode == Activity.RESULT_OK && data != null) {
                if (data.getClipData() != null && data.getClipData().getItemCount() > 0) {
                    int count = data.getClipData().getItemCount();
                    results = new Uri[count];
                    for (int i = 0; i < count; i++) {
                        results[i] = data.getClipData().getItemAt(i).getUri();
                    }
                } else if (data.getData() != null) {
                    results = new Uri[]{data.getData()};
                }
            }
            filePathCallback.onReceiveValue(results);
            filePathCallback = null;
            return;
        }
        super.onActivityResult(requestCode, resultCode, data);
    }

    /* ------------------------------------------------------------------ *
     * JS 桥：AndroidApp.saveFile / toast / getVersion
     * ------------------------------------------------------------------ */

    private final class AndroidAppBridge {

        @JavascriptInterface
        public String saveFile(String name, String content) {
            final String fileName = sanitizeFileName(name);
            final String body = content == null ? "" : content;

            String location = null;
            String error = null;
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    // Android 10+：写入公共下载目录 Download/齿间刷题/（MediaStore，无需存储权限）
                    location = saveToPublicDownloads(fileName, body);
                } else {
                    // Android 8/9：写应用专属外部目录兜底（无需申请存储权限）
                    location = saveToAppExternalFiles(fileName, body);
                }
            } catch (Exception primary) {
                Log.w(TAG, "MediaStore 保存失败，回退到应用外部目录", primary);
                try {
                    location = saveToAppExternalFiles(fileName, body);
                } catch (Exception fallback) {
                    Log.e(TAG, "saveFile 失败", fallback);
                    error = String.valueOf(fallback.getMessage());
                }
            }

            final String message = error == null ? ("已保存到 " + location) : ("保存失败：" + error);
            runOnUiThread(() -> Toast.makeText(MainActivity.this, message, Toast.LENGTH_LONG).show());
            // 返回值仅供调试/未来扩展；网页端只 toast，不依赖返回值
            return error == null ? ("ok:" + location) : ("error:" + error);
        }

        @JavascriptInterface
        public void toast(String msg) {
            showToast(msg == null ? "" : msg);
        }

        @JavascriptInterface
        public String getVersion() {
            return VERSION;
        }
    }

    /** API 29+：MediaStore.Downloads → 公共 Download/齿间刷题/ */
    private String saveToPublicDownloads(String fileName, String body) throws IOException {
        ContentResolver resolver = getContentResolver();
        ContentValues values = new ContentValues();
        values.put(MediaStore.Downloads.DISPLAY_NAME, fileName);
        values.put(MediaStore.Downloads.MIME_TYPE, "application/json");
        values.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/" + EXPORT_DIR_NAME);
        values.put(MediaStore.Downloads.IS_PENDING, 1);

        Uri collection = MediaStore.Downloads.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY);
        Uri item = resolver.insert(collection, values);
        if (item == null) {
            throw new IOException("MediaStore 插入失败");
        }
        try {
            OutputStream out = resolver.openOutputStream(item);
            if (out == null) {
                throw new IOException("MediaStore 打开输出流失败");
            }
            try {
                out.write(body.getBytes(StandardCharsets.UTF_8));
                out.flush();
            } finally {
                out.close();
            }
            ContentValues done = new ContentValues();
            done.put(MediaStore.Downloads.IS_PENDING, 0);
            resolver.update(item, done, null, null);
        } catch (IOException e) {
            try {
                resolver.delete(item, null, null);
            } catch (Exception ignored) {
                // 清理失败不影响主流程
            }
            throw e;
        }
        return Environment.DIRECTORY_DOWNLOADS + "/" + EXPORT_DIR_NAME + "/" + fileName;
    }

    /** API 26–28 兜底（以及 API 29+ 失败回退）：getExternalFilesDir(DOWNLOADS)/齿间刷题/ */
    private String saveToAppExternalFiles(String fileName, String body) throws IOException {
        File base = getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
        if (base == null) {
            base = getFilesDir();
        }
        File dir = new File(base, EXPORT_DIR_NAME);
        if (!dir.exists() && !dir.mkdirs()) {
            throw new IOException("无法创建目录 " + dir.getAbsolutePath());
        }
        File file = new File(dir, fileName);
        FileOutputStream fos = new FileOutputStream(file);
        try {
            fos.write(body.getBytes(StandardCharsets.UTF_8));
            fos.flush();
        } finally {
            fos.close();
        }
        return file.getAbsolutePath();
    }

    private static String sanitizeFileName(String name) {
        String raw = name == null ? "" : name.trim();
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < raw.length(); i++) {
            char c = raw.charAt(i);
            if (c < 0x20 || c == '/' || c == '\\' || c == ':' || c == '*' || c == '?'
                    || c == '"' || c == '<' || c == '>' || c == '|') {
                continue;
            }
            sb.append(c);
        }
        String out = sb.toString().trim();
        if (out.isEmpty()) {
            out = DEFAULT_EXPORT_NAME;
        }
        if (!out.toLowerCase(Locale.ROOT).endsWith(".json")) {
            out = out + ".json";
        }
        return out;
    }

    private void showToast(final String msg) {
        runOnUiThread(() -> Toast.makeText(MainActivity.this, msg, Toast.LENGTH_SHORT).show());
    }

    /* ------------------------------------------------------------------ *
     * 返回键：WebView 可后退则后退，否则 2 秒内双击退出
     * ------------------------------------------------------------------ */

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
            return;
        }
        long now = SystemClock.uptimeMillis();
        if (now - lastBackPressedAt <= EXIT_WINDOW_MS) {
            finish();
            return;
        }
        lastBackPressedAt = now;
        Toast.makeText(this, "再按一次退出", Toast.LENGTH_SHORT).show();
    }

    /* ------------------------------------------------------------------ *
     * 生命周期
     * ------------------------------------------------------------------ */

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        super.onSaveInstanceState(outState);
        if (webView != null) {
            webView.saveState(outState);
        }
    }

    @Override
    protected void onPause() {
        if (webView != null) {
            webView.onPause();
        }
        super.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (webView != null) {
            webView.onResume();
        }
    }

    @Override
    protected void onDestroy() {
        if (webView != null) {
            webView.setWebChromeClient(null);
            webView.setWebViewClient(null);
            webView.removeJavascriptInterface("AndroidApp");
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }
}
