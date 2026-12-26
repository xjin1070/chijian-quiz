package com.chijian.quiz;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.graphics.Typeface;
import android.net.ConnectivityManager;
import android.net.NetworkInfo;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.SystemClock;
import android.provider.MediaStore;
import android.provider.Settings;
import android.text.SpannableStringBuilder;
import android.text.Spanned;
import android.text.style.ForegroundColorSpan;
import android.text.style.StyleSpan;
import android.util.Log;
import android.util.TypedValue;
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
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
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
    private static final String VERSION = "1.2.0";

    /** 与 build.gradle 的 versionCode 保持一致，用于和 update.json 比较。 */
    private static final int VERSION_CODE = 4;

    /** 应用内更新清单（仓库根目录 update.json）；主源失败时尝试备用 CDN。 */
    private static final String UPDATE_JSON_URL =
            "https://raw.githubusercontent.com/xjin1070/chijian-quiz/main/update.json";
    private static final String UPDATE_JSON_URL_FALLBACK =
            "https://cdn.jsdelivr.net/gh/xjin1070/chijian-quiz@main/update.json";
    private static final String UPDATE_AUTHORITY = "com.chijian.quiz.update";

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
    private boolean updateCheckRunning = false;
    private boolean startupUpdatePromptShown = false;
    private UpdateStore updateStore;
    private File pendingInstallFile;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        debuggable = (getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0;
        updateStore = new UpdateStore(this);
        if (debuggable) {
            // 仅调试构建：adb am start --es cjq_debug_manifest_url <url> 可把更新清单指向本地模拟文件
            // （验收 A03/A05/A06/A07 用；正式构建不响应这些 extra）
            Intent launchIntent = getIntent();
            if (launchIntent != null) {
                if (launchIntent.hasExtra("cjq_debug_manifest_url")) {
                    updateStore.setDebugManifestUrl(UpdateStore.KEY_DEBUG_MAIN_URL,
                            launchIntent.getStringExtra("cjq_debug_manifest_url"));
                }
                if (launchIntent.hasExtra("cjq_debug_manifest_fallback_url")) {
                    updateStore.setDebugManifestUrl(UpdateStore.KEY_DEBUG_FALLBACK_URL,
                            launchIntent.getStringExtra("cjq_debug_manifest_fallback_url"));
                }
            }
        }

        configureWindow();

        webView = new WebView(this);
        webView.setBackgroundColor(PAGE_BG_COLOR);
        configureWebView(webView);
        setContentView(webView);

        if (savedInstanceState == null || webView.restoreState(savedInstanceState) == null) {
            webView.loadUrl(START_URL);
        }
        // 应用内更新：首屏后 1500 ms 静默跑更新流程
        //   Phase A（新版本首启「更新说明」，只展示一次）→ Phase B（检查更新，有新版才提示，其余静默）
        webView.postDelayed(this::runStartupUpdateFlow, 1500L);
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

        @JavascriptInterface
        public String getVersionCode() {
            return String.valueOf(VERSION_CODE);
        }

        /** 网页「检查更新」按钮调用：走与启动时相同的检查流程，并给出结果提示。 */
        @JavascriptInterface
        public void checkUpdate() {
            runOnUiThread(() -> checkForUpdate(true));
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
     * 应用内更新（update.json v1.2 + versions 版本历史）
     *   Phase A：新版本首启 → 「已更新到 vX」跨版本累积更新说明，只展示一次
     *   Phase B：检查更新 → 「发现新版本」→ 下载 APK（校验大小 + SHA-256）→ 拉起系统安装器
     * 规则见 docs/更新推送规格_v1.2.md；判定逻辑为 tools/update_rules.cjs 的 Java 移植（UpdateRules）。
     * ------------------------------------------------------------------ */

    /** 下载后的大小 / SHA-256 校验不通过（不安装、删半成品）。 */
    private static final class VerifyException extends IOException {
        VerifyException(String message) {
            super(message);
        }
    }

    @SuppressWarnings("deprecation")
    private boolean isNetworkAvailable() {
        try {
            ConnectivityManager cm = (ConnectivityManager) getSystemService(CONNECTIVITY_SERVICE);
            if (cm == null) {
                return false;
            }
            NetworkInfo ni = cm.getActiveNetworkInfo();
            return ni != null && ni.isConnected();
        } catch (Exception e) {
            return false;
        }
    }

    private void applyPatchNow(UpdateRules.PatchNow patch) {
        if (updateStore != null) {
            updateStore.applyPatchNow(patch);
        }
    }

    private void applyPatchAfterShow(UpdateRules.PatchAfterShow patch) {
        if (updateStore != null) {
            updateStore.applyPatchAfterShow(patch);
        }
    }

    /**
     * 启动更新流程（onCreate 后 1500 ms 调用）。
     * Phase A 需要展示「更新说明」时先拉清单；否则直接进入 Phase B。
     */
    private void runStartupUpdateFlow() {
        if (isFinishing()) {
            return;
        }
        UpdateRules.State state = updateStore.readState();
        // 先按「无清单」预判：不需要展示时直接进入 Phase B（不额外拉清单）
        UpdateRules.WhatsNewDecision dry =
                UpdateRules.decideWhatsNew(null, UpdateRules.PLATFORM_ANDROID, VERSION_CODE, state);
        if (!dry.waitManifest) {
            applyPatchNow(dry.patchNow);
            if (dry.patchAfterShow != null) {
                applyPatchAfterShow(dry.patchAfterShow);
            }
            checkForUpdate(false);
            return;
        }
        // 需要展示更新说明：拉清单（主源 → 备源 → last_good 缓存）
        new Thread(() -> {
            final UpdateRules.Manifest mf = isNetworkAvailable() ? fetchManifest(true) : null;
            runOnUiThread(() -> handleWhatsNewManifest(mf));
        }, "chijian-whatsnew").start();
    }

    /** Phase A：拿到清单（或 null）后判定是否展示「更新说明」。 */
    private void handleWhatsNewManifest(UpdateRules.Manifest mf) {
        if (isFinishing()) {
            return;
        }
        UpdateRules.State state = updateStore.readState();
        UpdateRules.WhatsNewDecision d =
                UpdateRules.decideWhatsNew(mf, UpdateRules.PLATFORM_ANDROID, VERSION_CODE, state);
        applyPatchNow(d.patchNow);
        if (d.waitManifest) {
            // 清单不可用：已记 pendingFromVersionCode，水位不动；本次启动静默，下次启动续上
            return;
        }
        if (d.show) {
            showWhatsNewDialog(d);
            return;
        }
        if (d.patchAfterShow != null) {
            applyPatchAfterShow(d.patchAfterShow);
        }
        checkForUpdate(false);
    }

    /** 弹窗 A：新版本首启「更新说明」（§7.2），单按钮「知道了」。 */
    private void showWhatsNewDialog(final UpdateRules.WhatsNewDecision d) {
        if (isFinishing()) {
            return;
        }
        final UpdateRules.WhatsNewModel model = UpdateRules.buildWhatsNewModel(d.entries, d.fromCode, d.toCode);
        float density = getResources().getDisplayMetrics().density;
        TextView content = new TextView(this);
        content.setPadding((int) (22 * density), (int) (12 * density), (int) (22 * density), (int) (8 * density));
        content.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15);
        content.setLineSpacing(0f, 1.35f);
        content.setText(buildWhatsNewText(model));
        ScrollView scroll = new ScrollView(this);
        scroll.addView(content);
        AlertDialog dialog = new AlertDialog.Builder(this)
                .setTitle(model.title)
                .setView(scroll)
                .setPositiveButton(model.confirmText, null)
                .create();
        dialog.setOnShowListener(dlg -> {
            // 弹窗真正显示后才推进水位 / 清 pending（只展示一次）
            if (d.patchAfterShow != null) {
                applyPatchAfterShow(d.patchAfterShow);
            }
        });
        dialog.setOnDismissListener(dlg -> {
            // 关闭（知道了 / 返回键）后 600 ms 再做 Phase B
            if (!isFinishing() && webView != null) {
                webView.postDelayed(() -> checkForUpdate(false), 600L);
            }
        });
        dialog.show();
    }

    /** 弹窗 A 的可滚动正文（副标题 + 每个版本一节，按 versionCode 升序）。 */
    private CharSequence buildWhatsNewText(UpdateRules.WhatsNewModel model) {
        SpannableStringBuilder sb = new SpannableStringBuilder();
        int s0 = sb.length();
        sb.append(model.subtitle).append("\n\n");
        sb.setSpan(new ForegroundColorSpan(0xFF5B6770), s0, sb.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
        for (int i = 0; i < model.sections.size(); i++) {
            UpdateRules.WhatsNewSection sec = model.sections.get(i);
            int h0 = sb.length();
            sb.append(sec.heading);
            int h1 = sb.length();
            sb.setSpan(new StyleSpan(Typeface.BOLD), h0, h1, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
            if (sec.date != null && !sec.date.isEmpty()) {
                int d0 = sb.length();
                sb.append("    ").append(sec.date);
                sb.setSpan(new ForegroundColorSpan(0xFF7A868C), d0, sb.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
            }
            sb.append("\n");
            for (String item : sec.items) {
                sb.append("• ").append(item).append("\n");
            }
            sb.append("\n");
        }
        return sb;
    }

    /**
     * Phase B：检查更新。
     * userInitiated=false：启动时静默检查（仅 has-update 弹窗，其余静默，允许 last_good 缓存）；
     * userInitiated=true：网页「检查更新」触发（toast 提示五种状态，必须联网成功，不用缓存）。
     */
    private void checkForUpdate(final boolean userInitiated) {
        if (updateCheckRunning) {
            return;
        }
        if (!isNetworkAvailable()) {
            if (userInitiated) {
                showToast("当前无网络连接，无法检查更新");
            }
            return;
        }
        updateCheckRunning = true;
        if (userInitiated) {
            showToast("正在检查更新…");
        }
        new Thread(() -> {
            final UpdateRules.Manifest mf = fetchManifest(!userInitiated);
            runOnUiThread(() -> {
                updateCheckRunning = false;
                if (isFinishing()) {
                    return;
                }
                UpdateRules.UpdateDecision dec =
                        UpdateRules.decideUpdate(mf, UpdateRules.PLATFORM_ANDROID, VERSION_CODE);
                if ("has-update".equals(dec.kind)) {
                    if (userInitiated || !startupUpdatePromptShown) {
                        startupUpdatePromptShown = true;
                        showUpdateDialog(dec.latest);
                    }
                } else if (userInitiated) {
                    showToast(UpdateRules.manualMessage(dec, VERSION_CODE, VERSION));
                }
            });
        }, "chijian-update-check").start();
    }

    /** 拉取并规范化 update.json：主源 → 备源；allowCache=true 时两源失败后回退 last_good（24 h TTL）。 */
    private UpdateRules.Manifest fetchManifest(boolean allowCache) {
        String[] urls = new String[]{UPDATE_JSON_URL, UPDATE_JSON_URL_FALLBACK};
        String[] names = new String[]{"raw", "jsdelivr"};
        if (debuggable && updateStore != null) {
            String dbgMain = updateStore.getDebugManifestUrl(UpdateStore.KEY_DEBUG_MAIN_URL);
            String dbgFallback = updateStore.getDebugManifestUrl(UpdateStore.KEY_DEBUG_FALLBACK_URL);
            if (!dbgMain.isEmpty() || !dbgFallback.isEmpty()) {
                // 调试构建：用本地模拟清单替代正式源（可只设主源 / 同时设备源）
                urls = new String[]{
                        dbgMain.isEmpty() ? null : dbgMain,
                        dbgFallback.isEmpty() ? null : dbgFallback};
                names = new String[]{"debug-main", "debug-fallback"};
            }
        }
        long now = System.currentTimeMillis();
        for (int i = 0; i < urls.length; i++) {
            if (urls[i] == null) {
                continue;
            }
            // 加时间戳避开 CDN 缓存（raw.githubusercontent 约 5 分钟、jsDelivr 更久）
            String body = httpGetText(urls[i] + "?ts=" + System.currentTimeMillis());
            if (body == null) {
                continue;
            }
            UpdateRules.Manifest mf = UpdateRules.normalizeManifest(body);
            if (mf == null) {
                Log.w(TAG, "update.json 无法解析: " + urls[i]);
                continue;
            }
            if (updateStore != null) {
                updateStore.saveLastGood(body, now, names[i]);
            }
            return mf;
        }
        if (allowCache && updateStore != null) {
            UpdateRules.Manifest cached = updateStore.loadLastGood(System.currentTimeMillis());
            if (cached != null) {
                Log.i(TAG, "两源均失败，使用 last_good 缓存清单");
                return cached;
            }
        }
        return null;
    }

    private static String httpGetText(String url) {
        HttpURLConnection conn = null;
        try {
            conn = openFollowingRedirects(url, 8000);
            if (conn.getResponseCode() != 200) {
                return null;
            }
            InputStream in = conn.getInputStream();
            ByteArrayOutputStream bos = new ByteArrayOutputStream();
            byte[] buf = new byte[4096];
            int n;
            int total = 0;
            try {
                while ((n = in.read(buf)) > 0) {
                    total += n;
                    if (total > 256 * 1024) {
                        return null; // 清单不会很大，超过上限视为异常（丢弃该源）
                    }
                    bos.write(buf, 0, n);
                }
            } finally {
                in.close();
            }
            return new String(bos.toByteArray(), StandardCharsets.UTF_8);
        } catch (Exception e) {
            Log.w(TAG, "读取 update.json 失败: " + url + " : " + e.getMessage());
            return null;
        } finally {
            if (conn != null) {
                conn.disconnect();
            }
        }
    }

    /** 手动跟随 301/302/303/307/308 跳转（GitHub Release 下载会跳到 CDN），最多 5 跳。 */
    private static HttpURLConnection openFollowingRedirects(String url, int timeoutMs) throws IOException {
        String current = url;
        for (int i = 0; i < 5; i++) {
            HttpURLConnection conn = (HttpURLConnection) new URL(current).openConnection();
            conn.setConnectTimeout(timeoutMs);
            conn.setReadTimeout(timeoutMs);
            conn.setInstanceFollowRedirects(false);
            conn.setRequestProperty("User-Agent", "ChijianQuiz/" + VERSION);
            int code = conn.getResponseCode();
            if (code == 301 || code == 302 || code == 303 || code == 307 || code == 308) {
                String loc = conn.getHeaderField("Location");
                conn.disconnect();
                if (loc == null || loc.isEmpty()) {
                    throw new IOException("重定向缺少 Location");
                }
                if (loc.startsWith("/")) {
                    URL base = new URL(current);
                    current = base.getProtocol() + "://" + base.getHost() + loc;
                } else {
                    current = loc;
                }
                continue;
            }
            return conn;
        }
        throw new IOException("重定向次数过多");
    }

    /** 弹窗 B：「发现新版本」（§7.3）。 */
    private void showUpdateDialog(final UpdateRules.Entry latest) {
        if (isFinishing()) {
            return;
        }
        final UpdateRules.UpdatePromptModel m =
                UpdateRules.buildUpdatePromptModel(latest, VERSION_CODE, VERSION);
        StringBuilder sb = new StringBuilder();
        if (m.summary != null && !m.summary.isEmpty()) {
            sb.append(m.summary).append("\n\n");
        }
        if (!m.changes.isEmpty()) {
            for (String c : m.changes) {
                sb.append("- ").append(c).append('\n');
            }
            sb.append('\n');
        }
        sb.append(m.versionLine).append('\n');
        if (m.sizeLine != null && !m.sizeLine.isEmpty()) {
            sb.append(m.sizeLine).append('\n');
        }
        sb.append(m.keepDataLine);
        new AlertDialog.Builder(this)
                .setTitle(m.title)
                .setMessage(sb.toString())
                .setPositiveButton(m.positiveText, (d, w) -> startUpdateDownload(latest))
                .setNegativeButton(m.negativeText, null)
                .show();
    }

    private void startUpdateDownload(final UpdateRules.Entry latest) {
        final UpdateRules.Asset asset = latest.android;
        if (asset == null) {
            showToast("检查更新失败：该平台暂无可用更新包");
            return;
        }
        if (!isNetworkAvailable()) {
            showToast("当前无网络连接，无法下载更新");
            return;
        }
        final String label = latest.versionName.isEmpty()
                ? String.valueOf(latest.versionCode) : latest.versionName;
        final AlertDialog progress = new AlertDialog.Builder(this)
                .setTitle("正在下载 v" + label)
                .setMessage("准备下载…")
                .setCancelable(false)
                .create();
        progress.show();
        new Thread(() -> {
            File outFile = null;
            String error = null;
            boolean badPackage = false;
            try {
                outFile = downloadApk(latest, asset, progress);
            } catch (VerifyException ve) {
                badPackage = true;
                error = "安装包校验不通过";
                Log.w(TAG, "下载校验失败", ve);
            } catch (Exception e) {
                error = e.getMessage() == null ? e.toString() : e.getMessage();
                Log.w(TAG, "下载更新失败", e);
            }
            final File resultFile = outFile;
            final String resultError = error;
            final boolean resultBad = badPackage;
            runOnUiThread(() -> {
                try {
                    progress.dismiss();
                } catch (Exception ignored) {
                    // 已关闭则忽略
                }
                if (resultFile == null) {
                    showToast(resultBad ? "下载失败：安装包校验不通过" : "下载失败：" + resultError);
                    return;
                }
                installApk(resultFile);
            });
        }, "chijian-update-download").start();
    }

    private void postDownloadProgress(final AlertDialog dialog, final long done, final long total) {
        runOnUiThread(() -> {
            if (dialog == null || !dialog.isShowing()) {
                return;
            }
            int pct = total > 0 ? (int) (done * 100 / total) : 0;
            dialog.setMessage("已下载 " + pct + "%（"
                    + String.format(Locale.ROOT, "%.2f", done / 1048576.0) + " MB）");
        });
    }

    /** 下载到 getExternalFilesDir(DOWNLOADS)/update/，校验大小与 SHA-256 后返回文件（§5.5）。 */
    private File downloadApk(final UpdateRules.Entry latest, final UpdateRules.Asset asset,
                             final AlertDialog progress) throws Exception {
        File base = getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
        if (base == null) {
            base = getFilesDir();
        }
        File dir = new File(base, UpdateProvider.DIR_NAME);
        if (!dir.exists() && !dir.mkdirs()) {
            throw new IOException("无法创建更新目录");
        }
        String versionName = latest.versionName.isEmpty()
                ? String.valueOf(latest.versionCode) : latest.versionName;
        String name = "chijian-quiz-" + versionName + ".apk";
        File tmp = new File(dir, name + ".part");
        File out = new File(dir, name);
        HttpURLConnection conn = openFollowingRedirects(asset.url, 10000);
        try {
            int code = conn.getResponseCode();
            if (code != 200) {
                throw new IOException("HTTP " + code);
            }
            long total = asset.size > 0 ? asset.size : conn.getContentLength();
            InputStream in = conn.getInputStream();
            FileOutputStream fos = new FileOutputStream(tmp);
            long done = 0;
            long last = 0;
            try {
                byte[] buf = new byte[8192];
                int n;
                while ((n = in.read(buf)) > 0) {
                    fos.write(buf, 0, n);
                    done += n;
                    if (done - last >= 64 * 1024) {
                        last = done;
                        postDownloadProgress(progress, done, total);
                    }
                }
                fos.flush();
            } finally {
                fos.close();
                in.close();
            }
            if (asset.size > 0 && done != asset.size) {
                throw new VerifyException("安装包校验不通过");
            }
            if (asset.sha256 != null && !asset.sha256.isEmpty()) {
                String digest = sha256Of(tmp);
                if (!digest.equalsIgnoreCase(asset.sha256)) {
                    throw new VerifyException("安装包校验不通过");
                }
            }
            if (out.exists()) {
                out.delete();
            }
            if (!tmp.renameTo(out)) {
                throw new IOException("无法写入安装包");
            }
            return out;
        } finally {
            conn.disconnect();
            if (tmp.exists()) {
                tmp.delete();
            }
        }
    }

    private static String sha256Of(File file) throws Exception {
        MessageDigest md = MessageDigest.getInstance("SHA-256");
        FileInputStream in = new FileInputStream(file);
        try {
            byte[] buf = new byte[8192];
            int n;
            while ((n = in.read(buf)) > 0) {
                md.update(buf, 0, n);
            }
        } finally {
            in.close();
        }
        byte[] digest = md.digest();
        StringBuilder sb = new StringBuilder();
        for (byte b : digest) {
            sb.append(String.format(Locale.ROOT, "%02x", b));
        }
        return sb.toString();
    }

    /** 拉起系统安装器。API 26+ 需先获得 “安装未知应用” 权限，没有则先引导去设置页。 */
    private void installApk(final File file) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                && !getPackageManager().canRequestPackageInstalls()) {
            pendingInstallFile = file;
            new AlertDialog.Builder(this)
                    .setTitle("需要允许安装未知应用")
                    .setMessage("请在接下来的设置页里允许「齿间刷题」安装未知应用，返回后会自动继续安装。")
                    .setPositiveButton("去设置", (d, w) -> {
                        try {
                            startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                                    Uri.parse("package:" + getPackageName())));
                        } catch (Exception e) {
                            showToast("无法打开系统设置");
                        }
                    })
                    .setNegativeButton("取消", (d, w) -> pendingInstallFile = null)
                    .show();
            return;
        }
        Uri uri = Uri.parse("content://" + UPDATE_AUTHORITY + "/" + file.getName());
        Intent intent = new Intent(Intent.ACTION_VIEW);
        intent.setDataAndType(uri, "application/vnd.android.package-archive");
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            startActivity(intent);
        } catch (ActivityNotFoundException e) {
            showToast("无法启动系统安装器");
        }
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
        // 从「安装未知应用」设置页返回后自动继续安装
        if (pendingInstallFile != null) {
            File f = pendingInstallFile;
            if (!f.exists()) {
                pendingInstallFile = null;
            } else if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O
                    || getPackageManager().canRequestPackageInstalls()) {
                pendingInstallFile = null;
                installApk(f);
            }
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
