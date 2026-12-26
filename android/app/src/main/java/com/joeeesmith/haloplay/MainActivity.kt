package com.joeeesmith.haloplay

import android.annotation.SuppressLint
import android.app.Activity
import android.app.AlertDialog
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Intent
import android.content.MutableContextWrapper
import android.graphics.Color
import android.net.Uri
import android.os.Bundle
import android.util.Log
import android.view.ViewGroup
import android.view.WindowManager
import android.webkit.JavascriptInterface
import android.webkit.JsResult
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.core.view.WindowInsetsControllerCompat
import androidx.webkit.WebViewAssetLoader
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.util.concurrent.Executors

/** Hosts the shared Halo Play interface (the same one the iPhone app uses) and answers its requests. */
class MainActivity : Activity() {
    private lateinit var web: WebView
    private val files = Executors.newSingleThreadExecutor() // in order, so a read never overtakes a write
    private val jobs = Executors.newCachedThreadPool()
    private var waitingApk: File? = null
    private lateinit var relay: Relay
    private var pageDied = false

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG)
        // Android rebuilds this screen when some settings change, such as the theme colours. The page moves across as it is,
        // so nothing reloads and whatever was playing or being typed is still there.
        @Suppress("DEPRECATION") val kept = lastNonConfigurationInstance as? Pair<*, *>
        if (kept != null) {
            web = kept.first as WebView; relay = kept.second as Relay
            (web.context as MutableContextWrapper).baseContext = this
            Log.i(TAG, "MAIN rebuilt, page kept")
        } else {
            Store.tidy(this)
            web = WebView(MutableContextWrapper(this)); relay = Relay()
        }
        relay.to = Bridge()
        web.setBackgroundColor(Color.rgb(5, 13, 24))
        web.overScrollMode = WebView.OVER_SCROLL_NEVER
        web.isHapticFeedbackEnabled = true
        web.setOnLongClickListener { true } // press and hold belongs to the interface, not to text selection
        with(web.settings) {
            javaScriptEnabled = true
            domStorageEnabled = true
            allowFileAccess = false
            mixedContentMode = WebSettings.MIXED_CONTENT_ALWAYS_ALLOW // provider artwork is often plain http
            textZoom = 100
            setSupportZoom(false)
        }
        val assets = WebViewAssetLoader.Builder().addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this)).build()
        web.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? {
                if (request.url.host != HOST) return null
                return when (request.url.path) {
                    "/__proxy" -> Net.proxy(request.url.getQueryParameter("u") ?: "")
                    "/__store" -> Store.open(this@MainActivity, files, request.url.getQueryParameter("name") ?: "")
                    else -> assets.shouldInterceptRequest(request.url)
                }
            }
            // Only our own page loads in the app; links open in the browser.
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                if (request.url.host == HOST) return false
                if (request.url.scheme == "https") try { startActivity(Intent(Intent.ACTION_VIEW, request.url)) } catch (e: Exception) { }
                return true
            }
            override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean { pageDied = true; recreate(); return true }
        }
        web.webChromeClient = object : WebChromeClient() {
            override fun onJsConfirm(v: WebView, url: String, message: String, r: JsResult): Boolean {
                AlertDialog.Builder(this@MainActivity).setMessage(message).setPositiveButton("OK") { _, _ -> r.confirm() }
                    .setNegativeButton("Cancel") { _, _ -> r.cancel() }.setOnCancelListener { r.cancel() }.show()
                return true
            }
            override fun onJsAlert(v: WebView, url: String, message: String, r: JsResult): Boolean {
                AlertDialog.Builder(this@MainActivity).setMessage(message).setPositiveButton("OK") { _, _ -> r.confirm() }.setOnCancelListener { r.cancel() }.show()
                return true
            }
        }
        setContentView(web)
        lastTheme?.let { theme(it) }
        if (kept != null) return
        web.addJavascriptInterface(relay, "HaloApp")
        web.loadUrl("https://$HOST/assets/www/index.html")
    }

    private fun js(code: String) = runOnUiThread { web.evaluateJavascript(code, null) }
    private fun reply(id: Int, json: String) = js("window.__reply($id,$json)")
    private fun emit(channel: String, payload: JSONObject) = js("window.__nativeEvent&&window.__nativeEvent(${JSONObject.quote(channel)},$payload)")

    @Suppress("OVERRIDE_DEPRECATION")
    override fun onRetainNonConfigurationInstance(): Any? {
        if (pageDied) return null
        (web.parent as? ViewGroup)?.removeView(web)
        return web to relay
    }

    /** What the page talks to. It stays the same when the screen is rebuilt, and passes everything to the current one. */
    class Relay {
        @Volatile internal var to: Target? = null
        @JavascriptInterface fun write(job: Int, name: String, part: String, last: Boolean): Boolean = to?.write(job, name, part, last) ?: false
        @JavascriptInterface fun post(id: Int, op: String, json: String) { to?.post(id, op, json) }
    }
    internal interface Target { fun write(job: Int, name: String, part: String, last: Boolean): Boolean; fun post(id: Int, op: String, json: String) }

    private inner class Bridge : Target {
        /** One piece of a file, written straight to disk. The last piece puts the finished file in place. */
        override fun write(job: Int, name: String, part: String, last: Boolean): Boolean = try {
            Store.append(this@MainActivity, name, job, part)
            if (last) files.submit { Store.finish(this@MainActivity, name, job) }.get()
            true
        } catch (e: Throwable) { Log.w(TAG, "write $name: ${e.javaClass.simpleName}"); Store.drop(this@MainActivity, name, job); false }
        override fun post(id: Int, op: String, json: String) {
            val a = try { JSONObject(json) } catch (e: Throwable) { Log.w(TAG, "$op: ${e.javaClass.simpleName}"); reply(id, "null"); return }
            fun work(pool: java.util.concurrent.ExecutorService, f: () -> String) = pool.execute { reply(id, try { f() } catch (e: Throwable) { Log.w(TAG, "$op: ${e.javaClass.simpleName}"); "null" }) }
            fun ui(f: () -> Unit) = runOnUiThread { f(); reply(id, "true") }
            when (op) {
                "info" -> work(files) {
                    val out = JSONObject().put("version", BuildConfig.VERSION_NAME)
                    Vault.read(this@MainActivity)?.let { out.put("creds", JSONObject(it)) }
                    if (BuildConfig.DEBUG) intent.getStringExtra("shot")?.let { out.put("shot", it) }
                    out.toString()
                }
                "saveCreds" -> work(files) { Vault.save(this@MainActivity, a.getString("creds")); "true" }
                "clearCreds" -> work(files) { Vault.clear(this@MainActivity); "true" }
                "remove" -> work(files) { Store.file(this@MainActivity, a.getString("name")).delete(); "true" }
                "sizes" -> work(files) { JSONObject().put("data", Store.size(Store.dir(this@MainActivity))).put("cache", Store.size(cacheDir)).toString() }
                "clearCache" -> ui { web.clearCache(true) }
                "keepAwake" -> ui { if (a.optBoolean("on")) window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON) else window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON) }
                "theme" -> ui { theme(a.optString("theme")) }
                "copy" -> ui { (getSystemService(CLIPBOARD_SERVICE) as ClipboardManager).setPrimaryClip(ClipData.newPlainText("Halo Play", a.optString("text"))) }
                "log" -> { Log.i(TAG, a.optString("msg")); reply(id, "true") }
                "syncHttp" -> work(jobs) { Net.syncHttp(a.optString("method", "GET"), a.optString("url"), a.optString("body")).toString() }
                "speedTest" -> work(jobs) { Net.speedTest(a.optString("url")).toString() }
                "probe" -> work(jobs) {
                    val urls = a.optJSONArray("urls") ?: JSONArray(); val ok = JSONArray()
                    for (i in 0 until urls.length()) { ok.put(Net.works(urls.getString(i))); emit("probe:progress", JSONObject().put("done", i + 1).put("total", urls.length())) }
                    JSONObject().put("ok", ok).toString()
                }
                "updateCheck" -> work(jobs) { try { Updater.check().toString() } catch (e: Exception) { JSONObject().put("error", e.message ?: "No connection").toString() } }
                "updateInstall" -> work(jobs) { try { val apk = Updater.download(this@MainActivity); runOnUiThread { install(apk) }; JSONObject().put("opened", true).toString() } catch (e: Exception) { JSONObject().put("error", e.message ?: "No connection").toString() } }
                "play" -> runOnUiThread {
                    PlayerActivity.start(this@MainActivity, a.getString("payload")) { result -> reply(id, JSONObject.quote(result)) }
                }
                else -> reply(id, "null")
            }
        }
    }

    @Suppress("DEPRECATION")
    private fun theme(t: String) {
        lastTheme = t
        val bg = when (t) { "light" -> Color.rgb(238, 240, 255); "grey" -> Color.rgb(11, 11, 11); else -> Color.rgb(5, 13, 24) }
        window.statusBarColor = bg; window.navigationBarColor = bg; web.setBackgroundColor(bg); window.decorView.setBackgroundColor(bg)
        WindowInsetsControllerCompat(window, web).apply { isAppearanceLightStatusBars = t == "light"; isAppearanceLightNavigationBars = t == "light" }
    }

    // ── Updates: Android shows its own install screen. The first time, it asks to allow installs from this app. ──
    private fun install(apk: File) {
        if (!Updater.allowed(this)) { waitingApk = apk; if (Updater.askPermission(this)) return; waitingApk = null }
        try { Updater.open(this, apk) } catch (e: Exception) { Log.w(TAG, "install: ${e.message}") }
    }
    override fun onResume() {
        super.onResume()
        val apk = waitingApk
        if (apk != null && Updater.allowed(this)) { waitingApk = null; install(apk) }
    }

    @Deprecated("Deprecated in Java")
    override fun onBackPressed() {
        web.evaluateJavascript("window.__back?window.__back():'exit'") { r -> if (r != "\"ok\"") moveTaskToBack(true) }
    }
    override fun onDestroy() { if (!isChangingConfigurations || pageDied) web.destroy(); super.onDestroy() }

    companion object {
        const val TAG = "HaloPlay"
        private var lastTheme: String? = null
        private const val HOST = "appassets.androidplatform.net"
    }
}
