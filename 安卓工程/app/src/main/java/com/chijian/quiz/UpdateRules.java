package com.chijian.quiz;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/**
 * 齿间刷题 · 更新判定规则（update.json v1.2）。
 *
 * Java 移植，语义与 tools/update_rules.cjs 和 docs/更新推送规格_v1.2.md 逐条对齐：
 *   normalizeManifest / latestFor / rangeEntries / decideWhatsNew / decideUpdate /
 *   manualMessage / buildWhatsNewModel / buildUpdatePromptModel
 *
 * 纯函数、不依赖 Android API，方便单测与审查。
 */
final class UpdateRules {

    static final String PLATFORM_ANDROID = "android";
    static final String PLATFORM_WINDOWS = "windows";

    private UpdateRules() {
    }

    /* ---------- 数据模型 ---------- */

    static final class Asset {
        String url = "";
        String sha256 = "";
        long size = 0L;
        String packageType = "";
    }

    static final class Entry {
        int versionCode;
        String versionName = "";
        String publishedAt = "";
        String title = "";
        String summary = "";
        List<String> changes = new ArrayList<>();
        Asset android;
        Asset windows;

        Asset asset(String platform) {
            if (PLATFORM_ANDROID.equals(platform)) {
                return android;
            }
            if (PLATFORM_WINDOWS.equals(platform)) {
                return windows;
            }
            return null;
        }
    }

    static final class Top {
        int versionCode;
        String versionName = "";
        String notes = "";
        String publishedAt = "";
        Asset android;
    }

    static final class Manifest {
        String mode = "legacy";
        Top top = new Top();
        List<Entry> entries = new ArrayList<>();
    }

    /** 本地更新状态（§4.1 的三个版本水位键），0 / null 表示无。 */
    static final class State {
        int shownVersionCode = 0;
        Integer lastBootVersionCode = null;
        Integer pendingFromVersionCode = null;
    }

    /** decideWhatsNew 返回的「立即写入」补丁（lastBoot / pendingFrom）。 */
    static final class PatchNow {
        Integer lastBootVersionCode = null;
        Integer pendingFromVersionCode = null; // null = 不改
    }

    /** 弹窗展示后写入的补丁（水位、清 pending）。 */
    static final class PatchAfterShow {
        Integer shownVersionCode = null; // null = 不改
        boolean clearPending = false;
    }

    static final class WhatsNewDecision {
        boolean show = false;
        List<Entry> entries = new ArrayList<>();
        int fromCode = 0;
        int toCode = 0;
        boolean waitManifest = false;
        PatchNow patchNow = new PatchNow();
        PatchAfterShow patchAfterShow = null;
    }

    static final class UpdateDecision {
        String kind = "no-manifest";
        Entry latest = null;
    }

    static final class WhatsNewSection {
        int versionCode;
        String heading = "";
        String date = "";
        List<String> items = new ArrayList<>();
    }

    static final class WhatsNewModel {
        String title = "";
        String subtitle = "";
        String rangeText = "";
        List<WhatsNewSection> sections = new ArrayList<>();
        String confirmText = "知道了";
    }

    static final class UpdatePromptModel {
        String title = "";
        String summary = "";
        List<String> changes = new ArrayList<>();
        String versionLine = "";
        String sizeLine = "";
        String keepDataLine = "数据不受影响，覆盖安装后学习记录保留。";
        String positiveText = "立即更新";
        String negativeText = "稍后";
    }

    /* ---------- 基础工具 ---------- */

    private static boolean isInt(double d) {
        return !Double.isNaN(d) && !Double.isInfinite(d) && Math.floor(d) == d;
    }

    /** 正整数 versionCode → int；否则 null（对齐 JS toCode）。 */
    static Integer toCode(Object v) {
        if (v == null || v == JSONObject.NULL) {
            return null;
        }
        double d;
        if (v instanceof Number) {
            d = ((Number) v).doubleValue();
        } else if (v instanceof String) {
            String s = ((String) v).trim();
            if (s.isEmpty()) {
                return null;
            }
            try {
                d = Double.parseDouble(s);
            } catch (NumberFormatException e) {
                return null;
            }
        } else {
            return null;
        }
        if (!isInt(d) || d <= 0 || d > Integer.MAX_VALUE) {
            return null;
        }
        return (int) d;
    }

    /** 只接受字符串，并 trim；对应 JS `typeof v === 'string' ? v.trim() : ''`。 */
    static String str(Object v) {
        return v instanceof String ? ((String) v).trim() : "";
    }

    private static double toNumber(Object v) {
        if (v instanceof Number) {
            return ((Number) v).doubleValue();
        }
        if (v instanceof String) {
            String s = ((String) v).trim();
            if (s.isEmpty()) {
                return 0;
            }
            try {
                return Double.parseDouble(s);
            } catch (NumberFormatException e) {
                return Double.NaN;
            }
        }
        if (v instanceof Boolean) {
            return ((Boolean) v) ? 1 : 0;
        }
        return Double.NaN;
    }

    /* ---------- 清单规范化（§3.3 / §5.2） ---------- */

    private static Asset normalizeAssetFields(Object urlObj, Object shaObj, Object sizeObj, Object packageTypeObj) {
        String url = str(urlObj);
        String sha = str(shaObj).toLowerCase(Locale.ROOT);
        if (!url.startsWith("https://")) {
            return null;
        }
        if (!sha.matches("[0-9a-f]{64}")) {
            return null;
        }
        double size = toNumber(sizeObj);
        Asset a = new Asset();
        a.url = url;
        a.sha256 = sha;
        a.size = (!Double.isNaN(size) && !Double.isInfinite(size) && size > 0) ? (long) Math.floor(size) : 0L;
        a.packageType = str(packageTypeObj);
        return a;
    }

    static Asset normalizeAsset(JSONObject a) {
        if (a == null) {
            return null;
        }
        return normalizeAssetFields(a.opt("url"), a.opt("sha256"), a.opt("size"), a.opt("packageType"));
    }

    /** 单条版本条目 → 规范条目；非法或 draft(released:false) 返回 null。 */
    static Entry normalizeEntry(Object item) {
        if (!(item instanceof JSONObject)) {
            return null;
        }
        JSONObject it = (JSONObject) item;
        Integer code = toCode(it.opt("versionCode"));
        if (code == null) {
            return null;
        }
        if (Boolean.FALSE.equals(it.opt("released"))) {
            return null;
        }
        Entry e = new Entry();
        e.versionCode = code;
        e.versionName = str(it.opt("versionName"));
        e.publishedAt = str(it.opt("publishedAt"));
        e.title = str(it.opt("title"));
        Object assetsObj = it.opt("assets");
        if (assetsObj instanceof JSONObject) {
            JSONObject assets = (JSONObject) assetsObj;
            e.android = normalizeAsset(assets.optJSONObject(PLATFORM_ANDROID));
            e.windows = normalizeAsset(assets.optJSONObject(PLATFORM_WINDOWS));
        }
        Object changesObj = it.opt("changes");
        if (changesObj instanceof JSONArray) {
            JSONArray arr = (JSONArray) changesObj;
            for (int i = 0; i < arr.length(); i++) {
                String s = str(arr.opt(i));
                if (!s.isEmpty()) {
                    e.changes.add(s);
                }
            }
        }
        if (e.android == null && e.windows == null) {
            return null; // 所有平台资产都非法/缺失 → 整条跳过
        }
        String summary = str(it.opt("summary"));
        if (summary.isEmpty() && !e.changes.isEmpty()) {
            summary = e.changes.get(0);
        }
        e.summary = summary;
        return e;
    }

    /** 解析并规范化 update.json；返回 null 表示整份不可用。 */
    static Manifest normalizeManifest(String input) {
        if (input == null) {
            return null;
        }
        String text = input;
        if (text.startsWith("\uFEFF")) {
            text = text.substring(1);
        }
        JSONObject raw;
        try {
            raw = new JSONObject(text);
        } catch (Exception e) {
            return null;
        }
        return normalizeManifest(raw);
    }

    static Manifest normalizeManifest(JSONObject raw) {
        if (raw == null) {
            return null;
        }
        Integer topCode = toCode(raw.opt("versionCode"));
        if (topCode == null) {
            return null;
        }
        Manifest mf = new Manifest();
        mf.top.versionCode = topCode;
        mf.top.versionName = str(raw.opt("versionName"));
        mf.top.notes = str(raw.opt("notes"));
        mf.top.publishedAt = str(raw.opt("publishedAt"));
        mf.top.android = normalizeAssetFields(raw.opt("apkUrl"), raw.opt("sha256"), raw.opt("apkSize"), "apk");

        Object versionsObj = raw.opt("versions");
        if (versionsObj instanceof JSONArray) {
            mf.mode = "v2";
            JSONArray arr = (JSONArray) versionsObj;
            Set<Integer> seen = new HashSet<>();
            for (int i = 0; i < arr.length(); i++) {
                Entry e = normalizeEntry(arr.opt(i));
                if (e == null || seen.contains(e.versionCode)) {
                    continue;
                }
                seen.add(e.versionCode);
                mf.entries.add(e);
            }
        }
        if (mf.entries.isEmpty()) {
            // 旧格式（仅顶层字段）或 versions 全无效 → 合成单条，退化为「仅提示最新版」
            mf.mode = "legacy";
            Entry e = new Entry();
            e.versionCode = mf.top.versionCode;
            e.versionName = mf.top.versionName;
            e.publishedAt = mf.top.publishedAt;
            e.title = "";
            e.summary = mf.top.notes;
            if (!mf.top.notes.isEmpty()) {
                e.changes.add(mf.top.notes);
            }
            e.android = mf.top.android;
            mf.entries.add(e);
        }
        Collections.sort(mf.entries, new Comparator<Entry>() {
            @Override
            public int compare(Entry a, Entry b) {
                return Integer.compare(a.versionCode, b.versionCode);
            }
        });
        return mf;
    }

    /* ---------- 查询（§5.3） ---------- */

    static Entry latestFor(Manifest mf, String platform) {
        if (mf == null) {
            return null;
        }
        Entry best = null;
        for (Entry e : mf.entries) {
            if (e.asset(platform) == null) {
                continue;
            }
            if (best == null || e.versionCode > best.versionCode) {
                best = e;
            }
        }
        return best;
    }

    static List<Entry> rangeEntries(Manifest mf, String platform, int fromExclusive, int toInclusive) {
        List<Entry> out = new ArrayList<>();
        if (mf == null) {
            return out;
        }
        for (Entry e : mf.entries) {
            if (e.asset(platform) == null) {
                continue;
            }
            if (e.versionCode > fromExclusive && e.versionCode <= toInclusive) {
                out.add(e);
            }
        }
        return out;
    }

    /* ---------- Phase A：新版本首启「跨版本累积更新说明」（§5.4） ---------- */

    static WhatsNewDecision decideWhatsNew(Manifest mf, String platform, int installed, State state) {
        State st = state == null ? new State() : state;
        int shown = st.shownVersionCode > 0 ? st.shownVersionCode : 0;
        Integer prevBoot = st.lastBootVersionCode != null && st.lastBootVersionCode > 0
                ? st.lastBootVersionCode : null;
        Integer pendingFrom = st.pendingFromVersionCode != null && st.pendingFromVersionCode > 0
                ? st.pendingFromVersionCode : null;

        int from;
        if (prevBoot != null && installed > prevBoot) {
            from = prevBoot;                       // 升级后首启
        } else if (pendingFrom != null) {
            from = pendingFrom;                    // 上次没弹成，续上
        } else if (prevBoot == null) {
            from = installed - 1;                  // 全新安装 / 首次引入本机制
        } else {
            from = installed - 1;                  // 同版本再启动：仅补弹自身
        }

        WhatsNewDecision d = new WhatsNewDecision();
        d.fromCode = from;
        d.toCode = installed;
        d.patchNow.lastBootVersionCode = installed;

        if (!(installed > shown && installed > from)) {
            return d;
        }
        if (mf == null) {
            // 清单不可用：记下待展示区间下界，水位不动，下次启动续上
            d.waitManifest = true;
            d.patchNow.pendingFromVersionCode = pendingFrom == null ? from : Math.min(pendingFrom, from);
            return d;
        }
        List<Entry> entries = rangeEntries(mf, platform, from, installed);
        PatchAfterShow after = new PatchAfterShow();
        after.shownVersionCode = Math.max(shown, installed);
        after.clearPending = true;
        if (entries.isEmpty()) {
            // 已装版本不在历史里 / 区间内无该平台条目 → 静默并推进水位，不重复尝试
            d.patchAfterShow = after;
            return d;
        }
        d.show = true;
        d.entries = entries;
        d.patchAfterShow = after;
        return d;
    }

    /* ---------- Phase B：检查更新（§5.5） ---------- */

    static UpdateDecision decideUpdate(Manifest mf, String platform, int installed) {
        UpdateDecision d = new UpdateDecision();
        if (mf == null) {
            d.kind = "no-manifest";
            return d;
        }
        Entry latest = latestFor(mf, platform);
        if (latest == null) {
            d.kind = "no-platform-asset";
            return d;
        }
        d.latest = latest;
        if (latest.versionCode > installed) {
            d.kind = "has-update";
        } else if (latest.versionCode == installed) {
            d.kind = "up-to-date";
        } else {
            d.kind = "downgrade";
        }
        return d;
    }

    private static String entryName(Entry e) {
        return e.versionName != null && !e.versionName.isEmpty() ? e.versionName : String.valueOf(e.versionCode);
    }

    /** 手动「检查更新」的提示文案（启动静默路径只在 has-update 时弹窗）。 */
    static String manualMessage(UpdateDecision decision, int installed, String installedName) {
        String cur = installedName != null && !installedName.isEmpty() ? "v" + installedName : "v" + installed;
        if ("has-update".equals(decision.kind)) {
            return "发现新版本 v" + entryName(decision.latest);
        }
        if ("up-to-date".equals(decision.kind)) {
            return "已是最新版本 " + cur;
        }
        if ("downgrade".equals(decision.kind)) {
            return "当前版本 " + cur + " 已是最新（线上版本 v" + entryName(decision.latest)
                    + " 低于已装版本，可能为测试版本）";
        }
        if ("no-platform-asset".equals(decision.kind)) {
            return "检查更新失败：该平台暂无可用更新包";
        }
        return "检查更新失败：无法获取更新信息";
    }

    /* ---------- 界面文案模型（§7.2 / §7.3） ---------- */

    static WhatsNewModel buildWhatsNewModel(List<Entry> entries, int fromCode, int toCode) {
        WhatsNewModel m = new WhatsNewModel();
        if (entries != null) {
            for (Entry e : entries) {
                WhatsNewSection s = new WhatsNewSection();
                s.versionCode = e.versionCode;
                s.heading = "v" + (e.versionName == null || e.versionName.isEmpty()
                        ? String.valueOf(e.versionCode) : e.versionName)
                        + (e.title == null || e.title.isEmpty() ? "" : " · " + e.title);
                s.date = e.publishedAt == null ? "" : e.publishedAt;
                if (!e.changes.isEmpty()) {
                    s.items.addAll(e.changes);
                } else if (e.summary != null && !e.summary.isEmpty()) {
                    s.items.add(e.summary);
                }
                m.sections.add(s);
            }
        }
        if (!m.sections.isEmpty()) {
            Entry last = entries.get(entries.size() - 1);
            m.title = "已更新到 v" + (last.versionName == null || last.versionName.isEmpty()
                    ? String.valueOf(toCode) : last.versionName);
        } else {
            m.title = "更新说明";
        }
        m.rangeText = "v" + fromCode + " → v" + toCode;
        m.subtitle = "以下为 " + m.rangeText + " 之间的全部更新（共 " + m.sections.size() + " 个版本）";
        m.confirmText = "知道了";
        return m;
    }

    static UpdatePromptModel buildUpdatePromptModel(Entry latest, int installed, String installedName) {
        UpdatePromptModel m = new UpdatePromptModel();
        String name = latest.versionName == null || latest.versionName.isEmpty()
                ? String.valueOf(latest.versionCode) : latest.versionName;
        Asset asset = latest.android != null ? latest.android : latest.windows;
        m.title = "发现新版本 v" + name;
        m.summary = latest.summary == null ? "" : latest.summary;
        int n = Math.min(6, latest.changes.size());
        for (int i = 0; i < n; i++) {
            m.changes.add(latest.changes.get(i));
        }
        m.versionLine = "当前版本 v"
                + (installedName == null || installedName.isEmpty() ? String.valueOf(installed) : installedName)
                + " → 新版本 v" + name;
        m.sizeLine = asset != null && asset.size > 0
                ? "安装包大小：" + String.format(Locale.ROOT, "%.2f", asset.size / 1048576.0) + " MB"
                : "";
        m.keepDataLine = "数据不受影响，覆盖安装后学习记录保留。";
        m.positiveText = "立即更新";
        m.negativeText = "稍后";
        return m;
    }
}
