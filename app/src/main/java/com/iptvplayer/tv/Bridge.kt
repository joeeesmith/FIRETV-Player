package com.iptvplayer.tv

import android.content.Intent
import android.net.Uri
import android.webkit.JavascriptInterface
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.widget.Toast
import org.json.JSONObject
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.RequestBody.Companion.toRequestBody
import java.io.ByteArrayInputStream
import java.io.File
import java.io.FileOutputStream
import java.io.FilterInputStream
import java.io.InputStream
import java.util.concurrent.Executors

/**
 * Connects the web UI to native code.
 *  - JavaScript interface `Android` for actions (connect, play, sign out…).
 *  - Intercepted requests for data, so large responses stream straight into the WebView:
 *      /x/<action>?…      Xtream API (credentials added here; catalogue responses cached on disk)
 *      /guide/search?…    Match Finder search over the full TV guide
 *      /guide/refresh     Re-download the guide
 */
class Bridge(private val act: MainActivity) {
    private val io = Executors.newFixedThreadPool(3)
    private val cacheDir = File(act.filesDir, "cache").apply { mkdirs() }
    private val cacheable = setOf("get_live_categories", "get_vod_categories", "get_series_categories", "get_live_streams", "get_vod_streams", "get_series")

    /** The login, pointed at whichever server address is working best right now. */
    private fun creds(): Creds? = Servers.creds(act)

    // ───────── JavaScript interface ─────────

    @JavascriptInterface fun ready() = act.runOnUiThread { act.hideSplash() }

    @JavascriptInterface fun version(): String = try {
        act.packageManager.getPackageInfo(act.packageName, 0).versionName ?: "1.0"
    } catch (e: Exception) { "1.0" }

    @JavascriptInterface fun connection(): String {
        val c = CredStore.load(act) ?: return ""
        return JSONObject().put("server", c.server).put("username", c.username).toString()
    }

    @JavascriptInterface fun connect(server: String, username: String, password: String, cb: String) {
        io.execute {
            val result = try {
                val (c, account) = Xtream.connect(server, username, password)
                val prev = CredStore.load(act)
                CredStore.save(act, c)
                val changed = prev == null || prev.server != c.server || prev.username != c.username
                if (changed) { clearCache(); Guide.clear(act); Servers.clear(act) }
                JSONObject().put("account", account).put("changed", changed).put("server", c.server)
            } catch (e: Throwable) {
                JSONObject().put("error", Xtream.mapError(e).toJson())
            }
            act.callJs(cb, result.toString())
        }
    }

    /**
     * Changes the server address, username or password from Settings. The new details are checked with the provider
     * first; if they don't work, the current login stays as it is. An empty password means "keep the one saved".
     */
    @JavascriptInterface fun changeLogin(server: String, username: String, password: String, cb: String) {
        io.execute {
            val result = try {
                val prev = CredStore.load(act)
                val sameUser = prev != null && prev.username == username.trim()
                val pass = if (password.isBlank() && sameUser) prev!!.password else password
                if (pass.isBlank()) throw XtreamException("invalidCredentials", "Enter the password for this username.")
                val (c, account) = Xtream.connect(server, username, pass)
                val moved = prev == null || prev.server != c.server
                CredStore.save(act, c)
                if (!sameUser) Servers.clear(act) else if (moved) Servers.useMain(act)
                if (!sameUser || moved) { clearCache(); Guide.clear(act) }
                JSONObject().put("account", account).put("server", c.server).put("sameUser", sameUser).put("changed", !sameUser || moved)
            } catch (e: Throwable) {
                JSONObject().put("error", Xtream.mapError(e).toJson())
            }
            act.callJs(cb, result.toString())
        }
    }

    /** Whether this Firestick can decode 4K smoothly (in hardware) and whether the TV it's plugged into shows 4K. */
    @JavascriptInterface fun uhd(): String {
        val decoder = try {
            android.media.MediaCodecList(android.media.MediaCodecList.REGULAR_CODECS).codecInfos.any { ci ->
                val n = ci.name.lowercase()
                !ci.isEncoder && !n.startsWith("omx.google.") && !n.startsWith("c2.android.") && "video/hevc" in ci.supportedTypes.map { it.lowercase() } &&
                    ci.getCapabilitiesForType("video/hevc").videoCapabilities?.isSizeSupported(3840, 2160) == true
            }
        } catch (e: Exception) { false }
        val screen = try {
            @Suppress("DEPRECATION") val d = act.windowManager.defaultDisplay
            android.os.Build.VERSION.SDK_INT >= 23 && d.supportedModes.any { maxOf(it.physicalWidth, it.physicalHeight) >= 3840 }
        } catch (e: Exception) { false }
        return JSONObject().put("decoder", decoder).put("screen", screen).toString()
    }

    // ───────── Film database (TMDB) ─────────

    /** True when this build carries a TMDB key. Without one, recommendations use the provider's own details only. */
    @JavascriptInterface fun hasTmdb(): Boolean = BuildConfig.TMDB_KEY.isNotBlank()

    /** Looks something up on TMDB. The key is added here, never in the page, and only TMDB's API can be reached. */
    @JavascriptInterface fun tmdb(path: String, cb: String) {
        io.execute {
            val r = try {
                val key = BuildConfig.TMDB_KEY.trim()
                if (key.isEmpty() || !Regex("^/(search|movie|tv)/[A-Za-z0-9/_]+(\\?.*)?$").matches(path)) throw IllegalArgumentException("Not allowed")
                val req = okhttp3.Request.Builder().header("Accept", "application/json")
                // TMDB gives out two kinds of key: a short one that goes in the address, and a long one that goes in a header.
                if (key.length > 40) req.url("https://api.themoviedb.org/3$path").header("Authorization", "Bearer $key")
                else req.url("https://api.themoviedb.org/3$path" + (if ('?' in path) "&" else "?") + "api_key=" + key)
                syncHttpClient.newCall(req.build()).execute().use { res -> JSONObject().put("status", res.code).put("body", res.body?.string() ?: "") }
            } catch (e: Throwable) { JSONObject().put("status", 0) }
            act.callJs(cb, r.toString())
        }
    }

    /**
     * Measures download speed from the provider for about 7 seconds. A film downloads as fast as the line allows,
     * so it measures real capacity; a live channel only shows the channel's own bitrate.
     */
    @JavascriptInterface fun speedTest(kind: String, id: String, ext: String, cb: String) {
        io.execute {
            val c = creds()
            val result = if (c == null) JSONObject().put("error", XtreamException("invalidCredentials", "Not signed in").toJson()) else try {
                val url = if (kind == "movie") Xtream.movieUrl(c, id.toLong(), ext) else Xtream.liveUrl(c, id.toLong(), "ts")
                val t0 = System.nanoTime()
                val conn = Xtream.open(url, 8000, 10000)
                var firstByteMs = -1L
                var total = 0L; var markBytes = 0L; var markAt = 0L; var lastAt = 0L
                conn.inputStream.use { input ->
                    val buf = ByteArray(1 shl 16)
                    while (true) {
                        val n = input.read(buf); if (n < 0) break
                        val now = System.nanoTime()
                        if (firstByteMs < 0) firstByteMs = (now - t0) / 1_000_000
                        total += n; lastAt = now
                        // Skip the first second (connection ramp-up), then measure.
                        if (markAt == 0L && now - t0 > 1_000_000_000L) { markAt = now; markBytes = total }
                        if (now - t0 > 7_000_000_000L || total > 80L * 1024 * 1024) break
                    }
                }
                conn.disconnect()
                val secs = if (markAt > 0 && lastAt > markAt) (lastAt - markAt) / 1e9 else (lastAt - t0) / 1e9
                val bytes = if (markAt > 0 && lastAt > markAt) total - markBytes else total
                val mbps = if (secs > 0) bytes * 8 / secs / 1_000_000 else 0.0
                JSONObject().put("mbps", mbps).put("kind", kind).put("firstByteMs", firstByteMs)
            } catch (e: Throwable) { JSONObject().put("error", Xtream.mapError(e).toJson()) }
            act.callJs(cb, result.toString())
        }
    }

    @JavascriptInterface fun account(cb: String) {
        io.execute {
            val c = creds()
            val result = if (c == null) JSONObject().put("error", XtreamException("invalidCredentials", "Not signed in").toJson()) else try {
                JSONObject().put("account", Xtream.connect(c.server, c.username, c.password).second)
            } catch (e: Throwable) { JSONObject().put("error", Xtream.mapError(e).toJson()) }
            act.callJs(cb, result.toString())
        }
    }

    @JavascriptInterface fun signOut() {
        CredStore.clear(act)
        Servers.clear(act)
        clearCache()
        Guide.clear(act)
    }

    // ───────── Feed check ─────────

    /**
     * Tries each live feed in turn for a few seconds and reports which ones actually send video.
     * One at a time, so it uses a single connection; pauses while something is playing.
     */
    @JavascriptInterface fun probeStreams(idsJson: String, cb: String) {
        io.execute {
            val out = JSONObject()
            val c = creds()
            if (c == null) { act.callJs(cb, JSONObject().put("error", "Not signed in").toString()); return@execute }
            val ids = try { org.json.JSONArray(idsJson) } catch (e: Exception) { org.json.JSONArray() }
            val total = minOf(ids.length(), 25)
            for (i in 0 until total) {
                while (PlayerActivity.playing) Thread.sleep(1000)
                val id = ids.optString(i)
                out.put(id, probeOne(Xtream.liveUrl(c, id.toLong(), "ts")))
                act.callPage("tvProbeProgress", JSONObject().put("done", i + 1).put("total", total).toString())
            }
            act.callJs(cb, JSONObject().put("results", out).toString())
        }
    }

    /** A feed "works" if it starts sending data within a few seconds (at least ~48 KB in 6 s). */
    private fun probeOne(url: String): Boolean = try {
        val conn = Xtream.open(url, 5000, 6000)
        if (conn.responseCode !in 200..299) { conn.disconnect(); false } else {
            val t0 = System.currentTimeMillis(); var got = 0L; val buf = ByteArray(16 * 1024)
            conn.inputStream.use { input ->
                while (got < 48 * 1024 && System.currentTimeMillis() - t0 < 6000) { val n = input.read(buf); if (n < 0) break; got += n }
            }
            conn.disconnect()
            got >= 48 * 1024
        }
    } catch (e: Exception) { false }

    // ───────── Device sync ─────────

    private val syncHttpClient by lazy {
        okhttp3.OkHttpClient.Builder().connectTimeout(12, java.util.concurrent.TimeUnit.SECONDS)
            .readTimeout(20, java.util.concurrent.TimeUnit.SECONDS).build()
    }

    /**
     * Sync requests go out from here rather than from the web page, so browser security rules (CORS) can never
     * block them. Only the sync database's address is allowed.
     */
    @JavascriptInterface fun syncHttp(method: String, url: String, body: String, cb: String) {
        io.execute {
            val r = try {
                if (!url.startsWith("https://firestore.googleapis.com/")) throw IllegalArgumentException("Not allowed")
                val media = "application/json; charset=utf-8".toMediaType()
                val reqBody = if (method == "GET" || method == "DELETE") null else body.toRequestBody(media)
                val req = okhttp3.Request.Builder().url(url).method(method, reqBody).build()
                syncHttpClient.newCall(req).execute().use { res ->
                    JSONObject().put("status", res.code).put("body", res.body?.string() ?: "")
                }
            } catch (e: Throwable) { JSONObject().put("status", 0).put("error", e.javaClass.simpleName + ": " + (e.message ?: "")) }
            act.callJs(cb, r.toString())
        }
    }

    // ───────── Backup servers ─────────

    @JavascriptInterface fun servers(cb: String) { io.execute { act.callJs(cb, JSONObject().put("servers", Servers.describe(act)).toString()) } }

    @JavascriptInterface fun addServer(url: String, cb: String) {
        io.execute {
            val r = try { JSONObject().put("added", Servers.add(act, url)).put("servers", Servers.describe(act)) }
            catch (e: Throwable) { JSONObject().put("error", Xtream.mapError(e).toJson()) }
            act.callJs(cb, r.toString())
        }
    }

    @JavascriptInterface fun removeServer(url: String, cb: String) {
        io.execute { Servers.remove(act, url); act.callJs(cb, JSONObject().put("servers", Servers.describe(act)).toString()) }
    }

    /** Times every address and switches to the fastest. */
    @JavascriptInterface fun rankServers(cb: String) {
        io.execute { act.callJs(cb, JSONObject().put("servers", Servers.rank(act)).toString()) }
    }

    @JavascriptInterface fun clearCache() { cacheDir.listFiles()?.forEach { it.delete() } }

    @JavascriptInterface fun play(payload: String) = act.runOnUiThread {
        act.startActivityForResult(Intent(act, PlayerActivity::class.java).putExtra("payload", payload), MainActivity.REQ_PLAYER)
    }

    @JavascriptInterface fun toast(msg: String) = act.runOnUiThread { Toast.makeText(act, msg, Toast.LENGTH_SHORT).show() }

    // ───────── App updates ─────────

    @JavascriptInterface fun checkUpdate(cb: String) {
        io.execute { act.callJs(cb, (try { Updater.check(act) } catch (e: Throwable) { JSONObject().put("error", e.message ?: "No connection") }).toString()) }
    }

    @JavascriptInterface fun installUpdate(cb: String) {
        io.execute { act.callJs(cb, (try { Updater.install(act) } catch (e: Throwable) { JSONObject().put("error", e.message ?: "No connection") }).toString()) }
    }

    @JavascriptInterface fun exit() = act.runOnUiThread { act.finish() }

    // ───────── Request interception ─────────

    fun intercept(req: WebResourceRequest): WebResourceResponse? {
        val u = req.url
        if (u.host != "appassets.androidplatform.net") return null
        val path = u.path ?: return null
        return when {
            path.startsWith("/x/") -> api(path.removePrefix("/x/"), u)
            path == "/guide/channels" -> guideChannels(u)
            path == "/guide/search" -> guideSearch(u)
            path == "/guide/refresh" -> guideRefresh()
            path == "/guide/status" -> json(200, Guide.status()?.toString() ?: "null")
            else -> null
        }
    }

    private fun json(code: Int, body: String) = WebResourceResponse(
        "application/json", "utf-8", code, if (code == 200) "OK" else "Error",
        mapOf("Cache-Control" to "no-store", "Access-Control-Allow-Origin" to "*"),
        ByteArrayInputStream(body.toByteArray()),
    )

    private fun err(e: Throwable) = json(599, JSONObject().put("error", Xtream.mapError(e).toJson()).toString())

    private fun api(action: String, u: Uri): WebResourceResponse {
        val c = creds() ?: return err(XtreamException("invalidCredentials", "Not signed in"))
        val fresh = u.getQueryParameter("_fresh") == "1"
        val params = LinkedHashMap<String, String>()
        for (k in u.queryParameterNames) if (k != "_fresh") params[k] = u.getQueryParameter(k) ?: ""
        val cacheFile = if (action in cacheable && params.isEmpty()) File(cacheDir, "$action.json") else null
        if (cacheFile != null && !fresh && cacheFile.exists()) {
            return WebResourceResponse("application/json", "utf-8", 200, "OK",
                mapOf("X-Cached-At" to cacheFile.lastModified().toString(), "Access-Control-Expose-Headers" to "X-Cached-At"),
                cacheFile.inputStream().buffered(1 shl 16))
        }
        // Try the server in use, then each backup in turn if it can't be reached; remember the one that worked.
        val tried = HashSet<String>()
        var server = c.server
        var lastErr: Throwable? = null
        while (server !in tried) {
            tried.add(server)
            try {
                val conn = Xtream.open(Xtream.apiUrl(c.copy(server = server), action, params), 12000, if (cacheFile != null) 180000 else 30000)
                val code = conn.responseCode
                if (code == 401 || code == 403) return err(XtreamException("invalidCredentials", "The username or password was not accepted."))
                if (code in 500..599) throw XtreamException("httpStatus", "The server returned an error (HTTP $code).")
                if (code !in 200..299) return err(XtreamException("httpStatus", "The server returned an error (HTTP $code)."))
                if (server != c.server) Servers.setActive(act, server)
                val body: InputStream = conn.inputStream.buffered(1 shl 16)
                val stream = if (cacheFile != null) TeeToFile(body, cacheFile) else body
                return WebResourceResponse("application/json", "utf-8", 200, "OK",
                    mapOf("X-Cached-At" to System.currentTimeMillis().toString(), "Access-Control-Expose-Headers" to "X-Cached-At"), stream)
            } catch (e: Throwable) {
                lastErr = e
                server = Servers.next(act, c, server) ?: break
            }
        }
        return err(lastErr ?: XtreamException("unreachable", "The server couldn't be reached."))
    }

    private fun guideSearch(u: Uri): WebResourceResponse {
        val c = creds() ?: return err(XtreamException("invalidCredentials", "Not signed in"))
        return try {
            val d = Guide.get(act, c, false)
            val now = System.currentTimeMillis()
            val from = u.getQueryParameter("from")?.toLongOrNull() ?: (now - 3 * 3600_000L)
            val to = u.getQueryParameter("to")?.toLongOrNull() ?: (now + 8 * 86400_000L)
            val res = Guide.search(d, u.getQueryParameter("q") ?: "", from, to, u.getQueryParameter("mo") != "0", u.getQueryParameter("limit")?.toIntOrNull() ?: 200)
            json(200, JSONObject().put("fetchedAt", d.fetchedAt).put("programmes", d.size).put("results", res).toString())
        } catch (e: Throwable) { err(e) }
    }

    /** Instant TV-guide data for the channels on screen; never blocks on a download. */
    private fun guideChannels(u: Uri): WebResourceResponse {
        val d = Guide.peek(act, creds()) ?: return json(200, "{\"ready\":false}")
        val now = System.currentTimeMillis()
        val ids = (u.getQueryParameter("ids") ?: "").split(',').filter { it.isNotBlank() }.take(80)
        val from = u.getQueryParameter("from")?.toLongOrNull() ?: now
        val to = u.getQueryParameter("to")?.toLongOrNull() ?: (now + 24 * 3600_000L)
        val per = u.getQueryParameter("n")?.toIntOrNull() ?: 8
        return json(200, JSONObject().put("ready", true).put("fetchedAt", d.fetchedAt).put("channels", Guide.schedules(d, ids, from, to, per)).toString())
    }

    /** Called once the UI is up: start loading the guide in the background so it's ready when needed. */
    @JavascriptInterface fun warmGuide() { Guide.prewarm(act, creds()) }

    private fun guideRefresh(): WebResourceResponse {
        val c = creds() ?: return err(XtreamException("invalidCredentials", "Not signed in"))
        return try {
            val d = Guide.get(act, c, true)
            json(200, JSONObject().put("fetchedAt", d.fetchedAt).put("programmes", d.size).toString())
        } catch (e: Throwable) { err(e) }
    }

    /** Writes the response to a cache file while the WebView reads it; only kept if fully read. */
    private class TeeToFile(input: InputStream, private val target: File) : FilterInputStream(input) {
        private val tmp = File(target.parentFile, target.name + ".part")
        private val out = FileOutputStream(tmp).buffered(1 shl 16)
        private var done = false
        override fun read(): Int { val b = super.read(); if (b >= 0) out.write(b) else finish(); return b }
        override fun read(b: ByteArray, off: Int, len: Int): Int {
            val n = super.read(b, off, len)
            if (n > 0) out.write(b, off, n) else if (n < 0) finish()
            return n
        }
        private fun finish() {
            if (done) return
            done = true
            try { out.close(); if (tmp.length() > 2) tmp.renameTo(target) else tmp.delete() } catch (e: Exception) { }
        }
        override fun close() {
            super.close()
            if (!done) { done = true; try { out.close() } catch (e: Exception) { }; tmp.delete() }
        }
    }
}
