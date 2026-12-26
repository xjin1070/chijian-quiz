# 齿间刷题 · 口腔医考知识点掌握系统

面向口腔执业（助理）医师考试的**离线刷题工具**：672 道题、11 个学科、210 个知识点，核心是**知识点掌握度评估**——每道题挂在知识点上，按作答记录算出 0–100 的掌握度并分五级，支持「掌握度测评」按知识点智能组卷出报告。

支持两种形态：**网页版**（零外部依赖，双击 `刷题软件/index.html` 即用）与**安卓 APK**（原生 WebView 壳；只有更新检查/下载用网络，刷题离线可用）。

## 下载

- **安卓 APK**：见 [Pre-release v1.2.0-pre.1](../../releases/tag/v1.2.0-pre.1) 附件 `chijian-quiz-android-v1.2.0-pre.1.apk`（1.05 MB，1,098,800 字节，SHA-256 `47A80F6886D3F635FB7263F411E5FB6E9D8DCE6CC1781B700E97A84119EB3B47`，Android 8.0+，minSdk 26 / targetSdk 34）。直接下载：<https://github.com/xjin1070/chijian-quiz/releases/download/v1.2.0-pre.1/chijian-quiz-android-v1.2.0-pre.1.apk>
- **网页版**：拉取仓库后双击 `打开齿间刷题.cmd`（Windows）或 `刷题软件/index.html`（Chrome / Edge 均可，无需服务器、无需联网）。
- 学习数据保存在浏览器 localStorage（或安卓 WebView 的 localStorage），换设备前请用「我的 → 导出学习数据」备份 JSON。

## 跨版本更新说明（1.2.0+）

- 新版本**第一次启动**会弹出「已更新到 vX」更新说明：按 `update.json` 的 `versions[]` 版本历史，列出**自设备原来已装版本到当前版本之间**的全部更新（中间隔了几个版本就逐版列出几节，按版本号升序），点「知道了」后不再展示（本地水位 `shown_whatsnew_version_code` 只升不降，只展示一次）。
- 安卓端本地状态在 `SharedPreferences("cjq_update_state")`：`shown_whatsnew_version_code` / `last_boot_version_code` / `pending_from_version_code` + `last_good` 清单缓存（24 h）；学习数据 `cjq_state_v1` 不受影响。
- 更新清单 `update.json` 为 **v1.2**：`schemaVersion: 2` + `versions[]`（每版 `title / summary / changes / assets.android[.windows]`）；顶层扁平字段保留并始终指向最新安卓版，1.1.x 老客户端照常收到更新提示。跨平台按 `assets` 隔离（没有该平台资产的版本不参与该平台的更新提示与说明）。
- 降级（线上版本低于已装）、无更新包、清单不可用、无网络各有对应文案：启动静默，仅手动「检查更新」给出提示。规格见 [`docs/更新推送规格_v1.2.md`](docs/更新推送规格_v1.2.md)。

## 应用内更新（1.1.0+）

- 安卓端启动时会静默读取仓库根目录的 [`update.json`](update.json)（主源 `raw.githubusercontent.com`，失败回退 jsDelivr）：若 `versionCode` 大于当前版本，弹出「发现新版本」→「立即更新」→ 下载 APK 并校验大小与 SHA-256 → 拉起系统安装器（Android 8+ 首次会引导去「安装未知应用」设置页）；覆盖安装后学习数据保留。
- 「我的 → 关于」有「检查更新」按钮，随时可手动检查（安卓端走原生弹窗；网页版比对同一份 `update.json`，给出下载链接）。
- 发布新版本时：构建 APK → 发布 Release 并上传附件 → 把 `update.json` 的 `versionCode / versionName / apkUrl / apkSize / sha256 / notes` 改成新值提交即可，已装旧版的用户下次打开就会收到更新。
- 说明：**1.0.0 及更早的旧版没有更新模块，无法被“推送”**，需要手动下载 1.1.0 覆盖安装一次（同包名同签名，数据不丢）；从 1.1.0 起才能收到应用内更新提示。`INTERNET` 权限仅用于更新检查与下载 APK，刷题功能本身仍然完全离线。

## 功能

| 模块 | 内容 |
| --- | --- |
| 首页 | 已练题数、正确率、已掌握知识点、连续学习天数；开始练习、掌握度测评、模拟考试、错题重练、薄弱强化；五级分布条 + 最需要加强的 5 个知识点 |
| 练习 | 学科/章节筛选，顺序 / 随机 / 薄弱强化 / 未做题 / 错题重练 / 收藏 六种模式，题量 10–全部，选项乱序，即时判题，自动下一题，上一题 / 下一题（回看已答题保留反馈，`←` 键），解析与出处，结束页展示各知识点掌握度变化 |
| 考试 | 选学科与题量（20/25/50/100）、倒计时（默认 72 秒/题）、答题卡、交卷统计（得分、学科汇总、按知识点错题） |
| 掌握度测评 | 按知识点组卷（每知识点 ≤2 题、上限 30、未测/薄弱优先），结束后出报告：正确率、覆盖知识点数、各学科掌握度、最薄弱 8 个知识点（一键专项练习）、测评前后掌握度变化 |
| 题库 | 672 题搜索 / 筛选 / 分页 / 详情；导入自定义题库 JSON；导出 / 导入学习数据；重置 |
| 分析 | 学科掌握度雷达图、最近 7 天答题柱状图、各学科知识点进度条（未测 / 薄弱 / 一般 / 熟练 / 精通）、最近学习记录 |
| 我的 | 即时判题、自动下一题、打乱选项、字号；数据导出 / 导入 / 重置；算法说明 |

## 知识点掌握度算法

对每个知识点（`subject + knowledgePoint`），取该知识点的全部作答记录（按时间升序）：

```
accuracy       = 答对次数 / 作答次数
recentAccuracy = 最近 min(10, n) 次作答的加权正确率（权重 1,2,…,k，越新越大）
streak         = 从最近一次往前连续答对的次数
coverage       = 该知识点下答对过的不同题目数 / 该知识点题目总数
mastery        = round(100 × (0.45×recentAccuracy + 0.30×accuracy + 0.15×coverage + 0.10×min(1, streak/3)))
```

- 等级：`未测`（无作答）/ `薄弱` <40 / `一般` 40–59 / `熟练` 60–79 / `精通` ≥80；掌握度 ≥80 记为「已掌握」。
- 学科掌握度 = 该学科已测知识点 mastery 的平均值。

`docs/掌握度模型_v2设计.md` 进一步给出「如何推测真实掌握」的模型（难度校正的 Elo/IRT 能力 θ + 遗忘曲线保持率 R + BKT 后验）与模拟验证（`tools/mastery_v2.cjs`、`tools/mastery_sim.cjs`，AUC 0.566→0.691、ECE 0.162→0.045），作为下一版接入的设计稿。

## 题库

- `题库/bank.json`：合并后的 672 题；`题库/parts/*.json`：11 个学科分卷；`题库/bank.stats.json`：统计。
- 网页版实际加载 `刷题软件/bank.js`（`window.QUIZ_BANK = {...}`，由 `tools/merge_bank.py` 生成）。
- 每题字段：`id`、`type`（single / multiple / judge / fill）、`stem`、`options`、`answer`、`explanation`、`subject`、`chapter`、`knowledgePoint`、`difficulty`(1–3)、`source`。

| 学科 | 题量 | 知识点 |
| --- | ---: | ---: |
| 牙体牙髓病学 | 65 | 24 |
| 牙周病学 | 72 | 23 |
| 口腔黏膜病学 | 56 | 22 |
| 儿童口腔医学 | 33 | 11 |
| 口腔颌面外科学 | 107 | 22 |
| 口腔修复学 | 68 | 20 |
| 口腔正畸学 | 83 | 24 |
| 口腔种植学 | 36 | 12 |
| 口腔解剖生理学 | 65 | 24 |
| 口腔组织病理学 | 46 | 15 |
| 口腔预防医学 | 41 | 13 |

题型：单选 407、判断 132、多选 83、填空 50；210 个知识点每个 ≥2 题。

## 目录结构

```
├─ 刷题软件/          # 网页版（index.html / styles.css / core.js / app.js / bank.js），零依赖
├─ 题库/              # bank.json、parts/ 11 个学科分卷、bank.stats.json
├─ 安卓工程/          # Android WebView 壳工程（纯 Java、无 androidx；Gradle 9.9.1 + AGP 9.5.1）
├─ tools/             # validate_bank.py、merge_bank.py、test_core.cjs、verify_apk.py、mastery_v2.cjs、qa/ *
├─ docs/              # 设计、规格、验收报告、截图
└─ 打开齿间刷题.cmd    # Windows 双击打开网页版
```

## 开发与验证

```powershell
# 1) 校验题库分卷（0 error 才通过）
python tools\validate_bank.py "题库\parts\牙体牙髓病学.json"

# 2) 合并全部学科 → 题库\bank.json + 刷题软件\bank.js
python tools\merge_bank.py

# 3) 核心逻辑单测（25 项）
node tools\test_core.cjs

# 4) 端到端测试（Playwright + 本机 Chrome，41 步；先 cd tools\qa && npm i）
node tools\qa\e2e.cjs

# 5) 「上一题」导航回归（27 项）
node tools\qa\prev_nav.cjs

# 6) 安卓 APK 静态验收（需 Android SDK build-tools 的 aapt2）
python tools\verify_apk.py <apk路径>
```

### 安卓构建

前置：JDK 17、Android SDK（platforms;android-37、build-tools;37.0.0）。在 `安卓工程/local.properties` 写 `sdk.dir=...`（不要提交到仓库），如默认 java 不是 17 在 `gradle.properties` 设 `org.gradle.java.home`。

```powershell
cd 安卓工程
.\gradlew.bat assembleDebug        # 产物：<module>\build\outputs\apk\debug\*-debug.apk
```

改了 `刷题软件/` 后，先把 5 个文件同步到 `安卓工程/<module>/src/main/assets/www/` 再构建（`verify_apk.py` 会校验哈希一致）。

## 截图

| 首页 | 练习 |
| --- | --- |
| ![home](docs/screenshots/home.png) | ![practice](docs/screenshots/practice-prev-mobile.png) |
| **掌握度测评报告** | **学习分析** |
| ![assess](docs/screenshots/assess-report.png) | ![analysis](docs/screenshots/analysis.png) |

## 说明

- 题库依据口腔执业（助理）医师考试复习笔记整理，仅供学习交流，做题请以教材为准。如发现错题，可在 `题库/parts/` 对应 JSON 修正后重新 `merge_bank.py`。
- 全部功能离线可用：网页版无任何外部请求；安卓 APK 不声明 `INTERNET` 权限。
- 本项目为预发布版本（pre-release），功能与题库仍在迭代。
