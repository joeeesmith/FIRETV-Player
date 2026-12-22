package com.iptvplayer.tv

import android.content.ActivityNotFoundException
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.content.FileProvider
import okhttp3.OkHttpClient
import okhttp3.Request
import org.json.JSONObject
import java.io.File
import java.security.MessageDigest
import java.util.concurrent.TimeUnit

/** "Check for updates": finds the newest release on GitHub, downloads it, checks it and opens Fire TV's install screen. */
object Updater {
    private const val LATEST = "https://api.github.com/repos/joeeesmith/FIRETV-Player/releases/latest"
    private const val APK = "IPTV-Player.apk"
    private val http by lazy { OkHttpClient.Builder().connectTimeout(12, TimeUnit.SECONDS).readTimeout(30, TimeUnit.SECONDS).build() }

    private class Release(val version: String, val build: Long, val url: String, val size: Long, val sha256: String)

    @Suppress("DEPRECATION")
    private fun installedBuild(act: MainActivity): Long = act.packageManager.getPackageInfo(act.packageName, 0).versionCode.toLong()

    private fun latest(): Release {
        val req = Request.Builder().url(LATEST).header("Accept", "application/vnd.github+json").header("User-Agent", "IPTV-Player").build()
        http.newCall(req).execute().use { res ->
            if (!res.isSuccessful) throw Exception("The update server answered ${res.code}")
            val j = JSONObject(res.body?.string() ?: "")
            val version = j.getString("tag_name").removePrefix("v")
            val assets = j.getJSONArray("assets")
            for (i in 0 until assets.length()) {
                val a = assets.getJSONObject(i)
                if (a.optString("name") == APK) return Release(version, version.substringAfterLast('.').toLong(),
                    a.getString("browser_download_url"), a.optLong("size"), a.optString("digest").removePrefix("sha256:"))
            }
        }
        throw Exception("No download in the latest release")
    }

    fun check(act: MainActivity): JSONObject {
        val r = latest()
        return JSONObject().put("latest", r.version).put("available", r.build > installedBuild(act))
    }

    /** Runs on a background thread. Ends with the system's own install screen, which asks the person to confirm. */
    fun install(act: MainActivity): JSONObject {
        val r = latest()
        if (r.build <= installedBuild(act)) return JSONObject().put("available", false)
        // Fire OS 5 and 6 installers can only read a plain file, so it goes in the app's external folder there.
        val dir = File(if (Build.VERSION.SDK_INT >= 24) act.cacheDir else (act.externalCacheDir ?: act.cacheDir), "update").apply { mkdirs() }
        val apk = File(dir, APK)
        val md = MessageDigest.getInstance("SHA-256")
        http.newCall(Request.Builder().url(r.url).header("User-Agent", "IPTV-Player").build()).execute().use { res ->
            val body = res.body
            if (!res.isSuccessful || body == null) throw Exception("The download answered ${res.code}")
            var got = 0L; var shown = -1
            body.byteStream().use { input ->
                apk.outputStream().use { out ->
                    val buf = ByteArray(1 shl 15)
                    while (true) {
                        val n = input.read(buf); if (n < 0) break
                        out.write(buf, 0, n); md.update(buf, 0, n); got += n
                        val pct = if (r.size > 0) (got * 100 / r.size).toInt() else 0
                        if (pct != shown) { shown = pct; act.callPage("tvUpdateProgress", JSONObject().put("pct", pct).toString()) }
                    }
                }
            }
        }
        val sha = md.digest().joinToString("") { "%02x".format(it) }
        if (r.sha256.isNotEmpty() && !sha.equals(r.sha256, true)) { apk.delete(); throw Exception("The download was incomplete. Please try again.") }
        act.runOnUiThread { act.installApk(apk) }
        return JSONObject().put("installing", true).put("latest", r.version)
    }

    /** False if Fire TV first needs "Install unknown apps" turned on for this app. */
    fun allowed(act: MainActivity) = Build.VERSION.SDK_INT < 26 || act.packageManager.canRequestPackageInstalls()

    fun askPermission(act: MainActivity): Boolean = try {
        act.startActivity(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + act.packageName))); true
    } catch (e: ActivityNotFoundException) { false } catch (e: SecurityException) { false }

    fun open(act: MainActivity, apk: File) {
        val uri = if (Build.VERSION.SDK_INT >= 24) FileProvider.getUriForFile(act, act.packageName + ".files", apk) else { apk.setReadable(true, false); Uri.fromFile(apk) }
        act.startActivity(Intent(Intent.ACTION_VIEW).setDataAndType(uri, "application/vnd.android.package-archive")
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK))
    }
}
