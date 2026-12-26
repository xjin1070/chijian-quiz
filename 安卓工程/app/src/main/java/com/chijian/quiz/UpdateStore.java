package com.chijian.quiz;

import android.content.Context;
import android.content.SharedPreferences;
import android.util.Log;

/**
 * 更新状态存储：SharedPreferences("cjq_update_state")，MODE_PRIVATE。
 * 键名与 docs/更新推送规格_v1.2.md §4.1 一致；任何读写异常都吞掉并当作空状态，不阻断启动。
 * 学习数据（WebView localStorage 的 cjq_state_v1）不在此处，互不影响。
 */
final class UpdateStore {

    private static final String TAG = "ChijianQuiz";

    static final String PREFS_NAME = "cjq_update_state";
    static final String KEY_SHOWN = "shown_whatsnew_version_code";
    static final String KEY_LAST_BOOT = "last_boot_version_code";
    static final String KEY_PENDING_FROM = "pending_from_version_code";
    static final String KEY_LAST_GOOD = "last_good_manifest";
    static final String KEY_LAST_GOOD_AT = "last_good_manifest_at";
    static final String KEY_LAST_GOOD_SOURCE = "last_good_manifest_source";

    /** 仅调试构建使用：模拟清单地址（adb am start --es cjq_debug_manifest_url <url> 写入）。 */
    static final String KEY_DEBUG_MAIN_URL = "debug_manifest_url";
    static final String KEY_DEBUG_FALLBACK_URL = "debug_manifest_fallback_url";

    /** last_good 缓存 TTL：24 h（§5.6）。 */
    static final long LAST_GOOD_TTL_MS = 24L * 60L * 60L * 1000L;

    private final SharedPreferences prefs;

    UpdateStore(Context context) {
        SharedPreferences p = null;
        try {
            p = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        } catch (Exception e) {
            Log.w(TAG, "读取更新状态失败，按空状态处理", e);
        }
        this.prefs = p;
    }

    /** 读取 §4.1 的三个版本水位键；读失败/损坏返回空状态（D15）。 */
    UpdateRules.State readState() {
        UpdateRules.State st = new UpdateRules.State();
        if (prefs == null) {
            return st;
        }
        try {
            int shown = prefs.getInt(KEY_SHOWN, 0);
            int boot = prefs.getInt(KEY_LAST_BOOT, 0);
            int pending = prefs.getInt(KEY_PENDING_FROM, 0);
            st.shownVersionCode = shown > 0 ? shown : 0;
            st.lastBootVersionCode = boot > 0 ? boot : null;
            st.pendingFromVersionCode = pending > 0 ? pending : null;
        } catch (Exception e) {
            Log.w(TAG, "更新状态损坏，按空状态处理", e);
            return new UpdateRules.State();
        }
        return st;
    }

    /** decideWhatsNew 返回后立即写：lastBootVersionCode / pendingFromVersionCode。 */
    void applyPatchNow(UpdateRules.PatchNow patch) {
        if (prefs == null || patch == null) {
            return;
        }
        try {
            SharedPreferences.Editor ed = prefs.edit();
            if (patch.lastBootVersionCode != null) {
                ed.putInt(KEY_LAST_BOOT, patch.lastBootVersionCode);
            }
            if (patch.pendingFromVersionCode != null) {
                ed.putInt(KEY_PENDING_FROM, patch.pendingFromVersionCode);
            }
            ed.apply();
        } catch (Exception e) {
            Log.w(TAG, "写更新状态失败", e);
        }
    }

    /** 弹窗真正显示后写：shownVersionCode 只升不降（max），并清 pendingFrom。 */
    void applyPatchAfterShow(UpdateRules.PatchAfterShow patch) {
        if (prefs == null || patch == null) {
            return;
        }
        try {
            int old = prefs.getInt(KEY_SHOWN, 0);
            SharedPreferences.Editor ed = prefs.edit();
            if (patch.shownVersionCode != null) {
                ed.putInt(KEY_SHOWN, Math.max(old, patch.shownVersionCode));
            }
            if (patch.clearPending) {
                ed.putInt(KEY_PENDING_FROM, 0);
            }
            ed.apply();
        } catch (Exception e) {
            Log.w(TAG, "写更新状态失败", e);
        }
    }

    /** 任一源成功解析后刷新 last_good 清单原文（含 legacy 清单）。 */
    void saveLastGood(String body, long atMs, String source) {
        if (prefs == null || body == null || body.isEmpty()) {
            return;
        }
        try {
            prefs.edit()
                    .putString(KEY_LAST_GOOD, body)
                    .putLong(KEY_LAST_GOOD_AT, atMs)
                    .putString(KEY_LAST_GOOD_SOURCE, source == null ? "" : source)
                    .apply();
        } catch (Exception e) {
            Log.w(TAG, "缓存更新清单失败", e);
        }
    }

    /** 调试用：读取模拟清单地址（空串 = 未设置，走正式源）。非调试构建不会调用。 */
    String getDebugManifestUrl(String key) {
        if (prefs == null) {
            return "";
        }
        try {
            String v = prefs.getString(key, "");
            return v == null ? "" : v.trim();
        } catch (Exception e) {
            return "";
        }
    }

    /** 调试用：写入/清除模拟清单地址（null 或空串 = 清除该键）。 */
    void setDebugManifestUrl(String key, String url) {
        if (prefs == null) {
            return;
        }
        try {
            SharedPreferences.Editor ed = prefs.edit();
            if (url == null || url.trim().isEmpty()) {
                ed.remove(key);
            } else {
                ed.putString(key, url.trim());
            }
            ed.apply();
        } catch (Exception e) {
            Log.w(TAG, "写调试清单地址失败", e);
        }
    }

    /**
     * 启动路径兜底：last_good 在 24 h TTL 内返回规范化清单，否则 null。
     * 时钟回拨（age < 0）按过期处理（D16：保守地重新联网拉取）。
     */
    UpdateRules.Manifest loadLastGood(long nowMs) {
        if (prefs == null) {
            return null;
        }
        try {
            String body = prefs.getString(KEY_LAST_GOOD, "");
            long at = prefs.getLong(KEY_LAST_GOOD_AT, 0L);
            if (body == null || body.isEmpty() || at <= 0L) {
                return null;
            }
            long age = nowMs - at;
            if (age < 0L || age > LAST_GOOD_TTL_MS) {
                return null;
            }
            return UpdateRules.normalizeManifest(body);
        } catch (Exception e) {
            Log.w(TAG, "读取缓存清单失败", e);
            return null;
        }
    }
}
