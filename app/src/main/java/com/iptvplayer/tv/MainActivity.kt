package com.iptvplayer.tv

import android.animation.ValueAnimator
import android.annotation.SuppressLint
import android.app.Activity
import android.content.Context
import android.content.Intent
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RectF
import android.graphics.Typeface
import android.os.Bundle
import android.os.SystemClock
import android.view.KeyEvent
import android.view.View
import android.view.WindowManager
import android.view.animation.LinearInterpolator
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import androidx.webkit.WebViewAssetLoader
import org.json.JSONObject
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.min
import kotlin.math.sin

class MainActivity : Activity() {
    companion object { const val REQ_PLAYER = 41 }

    private lateinit var web: WebView
    private lateinit var splash: SplashView
    private lateinit var bridge: Bridge
    private var splashShownAt = 0L
    private var lastBack = 0L

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        val root = FrameLayout(this)
        root.setBackgroundColor(Color.rgb(7, 7, 7))

        web = WebView(this)
        web.setBackgroundColor(Color.rgb(7, 7, 7))
        web.isFocusable = true
        web.isFocusableInTouchMode = true
        with(web.settings) {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            mediaPlaybackRequiresUserGesture = false
            cacheMode = WebSettings.LOAD_DEFAULT
            allowFileAccess = false
            mixedContentMode = WebSettings.MIXED_CONTENT_ALWAYS_ALLOW // provider artwork is often plain http
            textZoom = 100
        }
        web.setLayerType(View.LAYER_TYPE_HARDWARE, null)
        bridge = Bridge(this)
        val assets = WebViewAssetLoader.Builder().addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this)).build()
        web.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? =
                bridge.intercept(request) ?: assets.shouldInterceptRequest(request.url)
            @Deprecated("Deprecated in Java")
            override fun shouldOverrideUrlLoading(view: WebView, url: String): Boolean = true
        }
        web.webChromeClient = WebChromeClient()
        web.addJavascriptInterface(bridge, "Android")

        splash = SplashView(this)
        root.addView(web, FrameLayout.LayoutParams(-1, -1))
        root.addView(splash, FrameLayout.LayoutParams(-1, -1))
        setContentView(root)
        splashShownAt = SystemClock.uptimeMillis()
        web.loadUrl("https://appassets.androidplatform.net/assets/www/index.html")
        web.requestFocus()
    }

    fun hideSplash() {
        if (splash.visibility != View.VISIBLE) return
        // Keep the splash up just long enough to be seen; never delay a fast start by more than that.
        val wait = maxOf(0L, 900L - (SystemClock.uptimeMillis() - splashShownAt))
        splash.postDelayed({
            splash.animate().alpha(0f).setDuration(220).withEndAction { splash.visibility = View.GONE; splash.stop() }.start()
            web.requestFocus()
        }, wait)
    }

    /** Calls a named page function (window.<fn>) with a JSON argument. */
    fun callPage(fn: String, json: String) {
        web.post { web.evaluateJavascript("window.$fn && window.$fn($json)", null) }
    }
    fun callJs(cb: String, json: String) {
        web.post { web.evaluateJavascript("window.__native && window.__native(${JSONObject.quote(cb)}, $json)", null) }
    }

    private fun jsKey(name: String) {
        web.evaluateJavascript("window.tvKey && window.tvKey('$name')", null)
    }

    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        if (event.action == KeyEvent.ACTION_DOWN) {
            when (event.keyCode) {
                KeyEvent.KEYCODE_MENU -> { jsKey("menu"); return true }
                KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE, KeyEvent.KEYCODE_MEDIA_PLAY -> { jsKey("play"); return true }
                KeyEvent.KEYCODE_MEDIA_FAST_FORWARD -> { jsKey("ff"); return true }
                KeyEvent.KEYCODE_MEDIA_REWIND -> { jsKey("rw"); return true }
                KeyEvent.KEYCODE_BACK -> {
                    if (event.repeatCount > 0) return true
                    web.evaluateJavascript("window.tvBack ? window.tvBack() : 'exit'") { r ->
                        if (r == "\"exit\"") {
                            val now = SystemClock.uptimeMillis()
                            if (now - lastBack < 2500) finish()
                            else { lastBack = now; android.widget.Toast.makeText(this, "Press Back again to exit", android.widget.Toast.LENGTH_SHORT).show() }
                        }
                    }
                    return true
                }
            }
        }
        // Letting go of OK tells a short press from press-and-hold. Sent directly as well, in case the WebView drops its key-up.
        if (event.action == KeyEvent.ACTION_UP && (event.keyCode == KeyEvent.KEYCODE_DPAD_CENTER || event.keyCode == KeyEvent.KEYCODE_ENTER)) jsKey("okup")
        if (event.keyCode == KeyEvent.KEYCODE_BACK || event.keyCode == KeyEvent.KEYCODE_MENU) return true
        return super.dispatchKeyEvent(event)
    }

    @Deprecated("Deprecated in Java")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode == REQ_PLAYER) {
            val res = data?.getStringExtra("result") ?: "[]"
            web.evaluateJavascript("window.tvPlaybackDone && window.tvPlaybackDone($res)", null)
            web.requestFocus()
        }
    }

    // While the player is up, freeze the menu's JavaScript timers and rendering so the Firestick's CPU goes to video.
    override fun onResume() {
        super.onResume(); web.onResume(); web.resumeTimers()
        // Back from the "Install unknown apps" setting: carry on with the update if it's now allowed.
        val apk = waitingApk
        if (apk != null && Updater.allowed(this)) { waitingApk = null; openInstaller(apk) }
    }

    private var waitingApk: java.io.File? = null
    fun installApk(apk: java.io.File) {
        if (Updater.allowed(this)) { openInstaller(apk); return }
        waitingApk = apk
        if (Updater.askPermission(this)) android.widget.Toast.makeText(this, "Turn this app ON, then press Back", android.widget.Toast.LENGTH_LONG).show()
        else { waitingApk = null; openInstaller(apk) } // Fire TV's installer explains what to switch on
    }
    private fun openInstaller(apk: java.io.File) {
        try { Updater.open(this, apk) } catch (e: Exception) { callPage("tvUpdateFailed", "{}") }
    }

    override fun onPause() { web.onPause(); web.pauseTimers(); super.onPause() }
    override fun onDestroy() { web.destroy(); super.onDestroy() }
}

/** Instant native loading screen: "UP THE SAINTS" with a bouncing football. */
class SplashView(ctx: Context) : View(ctx) {
    private val bg = Paint().apply { color = Color.rgb(7, 7, 7) }
    private val white = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.WHITE }
    private val black = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.rgb(7, 7, 7) }
    private val outline = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.rgb(7, 7, 7); style = Paint.Style.STROKE }
    private val shadow = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.argb(110, 0, 0, 0) }
    private val glow = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.argb(46, 215, 25, 32) }
    private val red = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.rgb(215, 25, 32) }
    private val title = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.WHITE; textAlign = Paint.Align.CENTER; typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD); letterSpacing = 0.12f
    }
    private val sub = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.rgb(150, 150, 146); textAlign = Paint.Align.CENTER; letterSpacing = 0.25f }
    private var t = 0f
    private val anim = ValueAnimator.ofFloat(0f, 1f).apply {
        duration = 900; repeatCount = ValueAnimator.INFINITE; interpolator = LinearInterpolator()
        addUpdateListener { t = it.animatedValue as Float; invalidate() }
        start()
    }

    fun stop() = anim.cancel()

    override fun onDraw(c: Canvas) {
        val w = width.toFloat(); val h = height.toFloat()
        c.drawRect(0f, 0f, w, h, bg)
        val r = min(w, h) * 0.055f
        val floor = h * 0.56f
        val apex = h * 0.24f
        // Parabolic bounce with a little squash on impact.
        val p = 1f - (2f * t - 1f) * (2f * t - 1f)
        val cy = floor - r - p * (floor - apex - r)
        val impact = 1f - min(1f, abs(t - 0f) * 12f) + (1f - min(1f, abs(1f - t) * 12f))
        val squash = 1f - 0.18f * impact
        c.drawCircle(w / 2, floor - r, r * 3.2f, glow)
        val sw = r * (1.25f - 0.6f * p)
        c.drawOval(RectF(w / 2 - sw, floor - r * 0.12f, w / 2 + sw, floor + r * 0.12f), shadow)
        c.save()
        c.translate(w / 2, cy + r * (1 - squash))
        c.scale(1f + (1 - squash) * 0.6f, squash)
        c.rotate(t * 360f)
        drawBall(c, r)
        c.restore()
        title.textSize = h * 0.085f
        c.drawText("UP THE SAINTS", w / 2, h * 0.73f, title)
        val tw = title.measureText("UP THE SAINTS")
        c.drawRect(w / 2 - tw * 0.18f, h * 0.765f, w / 2 + tw * 0.18f, h * 0.775f, red)
        sub.textSize = h * 0.026f
        c.drawText("LOADING", w / 2, h * 0.84f, sub)
    }

    private fun drawBall(c: Canvas, r: Float) {
        c.drawCircle(0f, 0f, r, white)
        val pent = Path()
        for (i in 0 until 5) {
            val a = Math.toRadians(-90.0 + 72 * i)
            val x = (r * 0.42f * cos(a)).toFloat(); val y = (r * 0.42f * sin(a)).toFloat()
            if (i == 0) pent.moveTo(x, y) else pent.lineTo(x, y)
        }
        pent.close()
        c.drawPath(pent, black)
        for (i in 0 until 5) {
            val a = Math.toRadians(-90.0 + 72 * i)
            c.drawCircle((r * 0.93f * cos(a)).toFloat(), (r * 0.93f * sin(a)).toFloat(), r * 0.22f, black)
        }
        outline.strokeWidth = r * 0.07f
        c.drawCircle(0f, 0f, r, outline)
    }
}
