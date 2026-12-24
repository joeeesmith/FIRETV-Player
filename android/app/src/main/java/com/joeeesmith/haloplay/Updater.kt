package com.joeeesmith.haloplay

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.content.FileProvider
import okhttp3.Request
import org.json.JSONObject
import java.io.File
import java.security.MessageDigest

/** "Check for updates": looks up the newest version, downloads it, checks it and opens Android's install screen. */
object Updater {
    private const val LATEST = "https://raw.githubusercontent.com/joeeesmith/FIRETV-Player/android-updates/latest.json"
    private fun latest(): JSONObject = Net.http.newCall(Request.Builder().url(LATEST + "?t=" + System.currentTimeMillis() / 60000).build()).execute().use {
        if (!it.isSuccessful) throw Exception("The update server answered ${it.code}")
        JSONObject(it.body!!.string())
    }
    private fun newer(l: JSONObject) = l.getInt("code") > BuildConfig.VERSION_CODE
    fun check(): JSONObject = latest().let { JSONObject().put("current", BuildConfig.VERSION_NAME).put("latest", it.getString("version")).put("available", newer(it)).put("notes", it.optString("notes")) }

    fun download(act: Activity): File {
        val l = latest()
        if (!newer(l)) throw Exception("You have the latest version")
        val apk = File(File(act.cacheDir, "update").apply { mkdirs() }, "Halo-Play-Android.apk"); val md = MessageDigest.getInstance("SHA-256")
        Net.http.newCall(Request.Builder().url(l.getString("url")).build()).execute().use { r ->
            if (!r.isSuccessful) throw Exception("The download answered ${r.code}")
            r.body!!.byteStream().use { i -> apk.outputStream().use { o -> val buf = ByteArray(1 shl 15); while (true) { val n = i.read(buf); if (n < 0) break; o.write(buf, 0, n); md.update(buf, 0, n) } } }
        }
        if (md.digest().joinToString("") { "%02x".format(it) } != l.getString("sha256")) { apk.delete(); throw Exception("The download was incomplete. Please try again.") }
        return apk
    }
    fun allowed(act: Activity) = Build.VERSION.SDK_INT < 26 || act.packageManager.canRequestPackageInstalls()
    fun askPermission(act: Activity) = try { act.startActivity(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + act.packageName))); true } catch (e: Exception) { false }
    fun open(act: Activity, apk: File) = act.startActivity(Intent(Intent.ACTION_VIEW)
        .setDataAndType(FileProvider.getUriForFile(act, act.packageName + ".files", apk), "application/vnd.android.package-archive")
        .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK))
}
