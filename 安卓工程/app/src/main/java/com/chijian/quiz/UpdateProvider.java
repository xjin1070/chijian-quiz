package com.chijian.quiz;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.database.Cursor;
import android.net.Uri;
import android.os.Environment;
import android.os.ParcelFileDescriptor;

import java.io.File;
import java.io.FileNotFoundException;

/**
 * 应用内更新用的只读 ContentProvider：
 * content://com.chijian.quiz.update/<文件名> → getExternalFilesDir(DOWNLOADS)/update/<文件名>
 *
 * Android 7+ 不允许把 file:// URI 交给安装器（FileUriExposedException），
 * 自建一个不导出的 Provider 即可零依赖地提供 content:// 安装 URI。
 */
public class UpdateProvider extends ContentProvider {

    public static final String AUTHORITY = "com.chijian.quiz.update";
    public static final String DIR_NAME = "update";

    @Override
    public boolean onCreate() {
        return true;
    }

    @Override
    public Cursor query(Uri uri, String[] projection, String selection, String[] selectionArgs, String sortOrder) {
        return null;
    }

    @Override
    public String getType(Uri uri) {
        return "application/vnd.android.package-archive";
    }

    @Override
    public Uri insert(Uri uri, ContentValues values) {
        return null;
    }

    @Override
    public int delete(Uri uri, String selection, String[] selectionArgs) {
        return 0;
    }

    @Override
    public int update(Uri uri, ContentValues values, String selection, String[] selectionArgs) {
        return 0;
    }

    @Override
    public ParcelFileDescriptor openFile(Uri uri, String mode) throws FileNotFoundException {
        String name = uri.getLastPathSegment();
        if (name == null || name.isEmpty() || name.contains("/") || name.contains("..")) {
            throw new FileNotFoundException("invalid name: " + name);
        }
        File base = getContext().getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
        if (base == null) {
            base = getContext().getFilesDir();
        }
        File file = new File(new File(base, DIR_NAME), name);
        if (!file.exists()) {
            throw new FileNotFoundException(file.getAbsolutePath());
        }
        return ParcelFileDescriptor.open(file, ParcelFileDescriptor.MODE_READ_ONLY);
    }
}
