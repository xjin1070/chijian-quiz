#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Verify the Android APK for 齿间刷题 (静态验收，无需设备).

Usage:
    python tools\\verify_apk.py [apk_path]

Default apk: 安卓工程\\交付\\齿间刷题-安卓-v1.1.1.apk
Exit codes: 0 all PASS, 1 some FAIL, 2 apk not found.
"""
import hashlib
import os
import re
import subprocess
import sys
import zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
DEFAULT_APK = os.path.join(ROOT, "安卓工程", "交付", "齿间刷题-安卓-v1.1.1.apk")
WEB_DIR = os.path.join(ROOT, "刷题软件")
SDK = os.environ.get("ANDROID_HOME") or os.environ.get("ANDROID_SDK_ROOT") or os.path.join(os.environ.get("LOCALAPPDATA") or os.path.expanduser("~"), "Android", "Sdk")
WWW_FILES = ["index.html", "styles.css", "core.js", "app.js", "bank.js"]
ALLOW_DIFF = {"app.js"}  # 安卓桥改了 exportState，允许不同

EXPECT_PACKAGE = "com.chijian.quiz"
EXPECT_VERSION_NAME = "1.1.1"
EXPECT_VERSION_CODE = "3"
EXPECT_MIN_SDK = "26"
EXPECT_TARGET_SDK = "34"
EXPECT_LABEL = "齿间刷题"


def find_aapt2():
    for bt in ("37.0.0", "36.0.0"):
        p = os.path.join(SDK, "build-tools", bt, "aapt2.exe")
        if os.path.isfile(p):
            return p
    return None


def sha256_bytes(data):
    return hashlib.sha256(data).hexdigest()


def main(argv):
    apk = argv[1] if len(argv) > 1 else DEFAULT_APK
    if not os.path.isfile(apk):
        print("APK NOT FOUND:", apk)
        return 2
    print("APK:", apk)
    print("size: %d bytes (%.2f MiB)" % (os.path.getsize(apk), os.path.getsize(apk) / 1048576.0))
    print("sha256:", sha256_bytes(open(apk, "rb").read()))

    results = []

    def check(name, ok, detail=""):
        results.append((name, ok))
        print(("PASS  " if ok else "FAIL  ") + name + (("  — " + detail) if detail else ""))

    # ---- aapt2 badging ----
    aapt2 = find_aapt2()
    if not aapt2:
        check("aapt2 found", False, "build-tools not found under " + SDK)
    else:
        out = subprocess.run([aapt2, "dump", "badging", apk], capture_output=True)
        text = out.stdout.decode("utf-8", "replace")
        if out.returncode != 0:
            check("aapt2 dump badging", False, out.stderr.decode("utf-8", "replace")[:200])
        else:
            def grab(pat):
                m = re.search(pat, text)
                return m.group(1) if m else ""

            pkg = grab(r"package: name='([^']+)'")
            vcode = grab(r"versionCode='([^']+)'")
            vname = grab(r"versionName='([^']+)'")
            minsdk = grab(r"minSdkVersion:'([^']+)'")
            targetsdk = grab(r"targetSdkVersion:'([^']+)'")
            label = grab(r"application-label:'([^']*)'")
            activity = grab(r"launchable-activity: name='([^']+)'")
            print("badging: package=%s versionCode=%s versionName=%s minSdk=%s targetSdk=%s label=%s activity=%s"
                  % (pkg, vcode, vname, minsdk, targetsdk, label, activity))
            check("package == " + EXPECT_PACKAGE, pkg == EXPECT_PACKAGE, pkg)
            check("versionName == " + EXPECT_VERSION_NAME, vname == EXPECT_VERSION_NAME, vname)
            check("versionCode == " + EXPECT_VERSION_CODE, vcode == EXPECT_VERSION_CODE, vcode)
            check("minSdk == " + EXPECT_MIN_SDK, minsdk == EXPECT_MIN_SDK, minsdk)
            check("targetSdk == " + EXPECT_TARGET_SDK, targetsdk == EXPECT_TARGET_SDK, targetsdk)
            check("label == " + EXPECT_LABEL, label == EXPECT_LABEL, label)
            check("launchable activity", activity == "com.chijian.quiz.MainActivity", activity)

            perms = re.findall(r"uses-permission: name='([^']+)'", text)
            print("uses-permission:", perms if perms else "(none)")
            check("INTERNET permission (应用内更新)", "android.permission.INTERNET" in perms)
            check("ACCESS_NETWORK_STATE permission", "android.permission.ACCESS_NETWORK_STATE" in perms)
            check("REQUEST_INSTALL_PACKAGES permission", "android.permission.REQUEST_INSTALL_PACKAGES" in perms)
            unexpected = [p for p in perms if p not in (
                "android.permission.INTERNET", "android.permission.ACCESS_NETWORK_STATE",
                "android.permission.REQUEST_INSTALL_PACKAGES")]
            check("no unexpected permissions", not unexpected, str(unexpected) if unexpected else "")

    # ---- zip contents ----
    z = zipfile.ZipFile(apk)
    names = set(z.namelist())
    check("classes.dex present", "classes.dex" in names)
    check("AndroidManifest.xml present", "AndroidManifest.xml" in names)
    check("resources.arsc present", "resources.arsc" in names)

    for fn in WWW_FILES:
        entry = "assets/www/" + fn
        if entry not in names:
            check("assets/www/" + fn + " present", False, "missing")
            continue
        apk_hash = sha256_bytes(z.read(entry))
        local_path = os.path.join(WEB_DIR, fn)
        if not os.path.isfile(local_path):
            check("assets/www/" + fn + " hash vs 刷题软件", False, "local file missing")
            continue
        local_hash = sha256_bytes(open(local_path, "rb").read())
        if apk_hash == local_hash:
            check("assets/www/" + fn + " == 刷题软件 (sha256)", True, apk_hash[:16])
        elif fn in ALLOW_DIFF:
            check("assets/www/" + fn + " differs (expected: Android bridge)", True,
                  apk_hash[:16] + " vs " + local_hash[:16])
        else:
            check("assets/www/" + fn + " == 刷题软件 (sha256)", False, apk_hash[:16] + " vs " + local_hash[:16])

    extra = sorted(n for n in names if n.startswith("assets/") and not n.startswith("assets/www/"))
    check("no unexpected assets/ entries", not extra, str(extra) if extra else "")

    passed = sum(1 for _, ok in results if ok)
    failed = len(results) - passed
    print("\n==== APK VERIFY: %d PASS / %d FAIL ====" % (passed, failed))
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
