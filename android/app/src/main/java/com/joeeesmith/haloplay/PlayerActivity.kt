package com.joeeesmith.haloplay

import android.annotation.SuppressLint
import android.app.Activity
import android.app.AlertDialog
import android.app.PictureInPictureParams
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.res.ColorStateList
import android.content.res.Configuration
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.provider.Settings
import android.util.Log
import android.util.Rational
import android.util.TypedValue
import android.view.GestureDetector
import android.view.Gravity
import android.view.MotionEvent
import android.view.ScaleGestureDetector
import android.view.View
import android.view.WindowManager
import android.widget.FrameLayout
import android.widget.ImageButton
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.SeekBar
import android.widget.TextView
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import org.json.JSONArray
import org.json.JSONObject
import java.util.Locale

/**
 * Full-screen player, the same as the iPhone's: skip credits, next episode, double tap to skip, pinch to fill,
 * picture in picture, and automatic recovery (other player → other format → another copy of the channel).
 */
class PlayerActivity : Activity() {
    companion object {
        private var payload = JSONObject()
        private var done: ((String) -> Unit)? = null
        private var open: PlayerActivity? = null
        private var carryOn = 0 // the episode to pick up from if Android restarts this screen
        /** The list of episodes can be too long for Android's own way of passing data between screens, so it's handed over here. */
        fun start(from: Activity, json: String, then: (String) -> Unit) {
            open?.close()
            payload = JSONObject(json); done = then; carryOn = 0
            from.startActivity(Intent(from, PlayerActivity::class.java))
        }
        private val RED = Color.rgb(199, 0, 0); private val PALE = Color.rgb(208, 211, 255); private val GLASS = Color.argb(41, 208, 211, 255)
        private val VLC_FIRST = setOf("avi", "wmv", "flv", "divx", "rmvb", "vob", "mpg", "mpeg", "asf")
    }

    private lateinit var kind: String
    private var live = false
    private lateinit var items: JSONArray
    private val alts = ArrayDeque<JSONObject>()
    private var index = 0
    private var item = JSONObject()
    private var engine: Engine? = null
    private var usingVlc = false; private var triedOther = false; private var triedFallback = false; private var reconnects = 0
    private var url = ""
    private var state = St.LOADING
    private var loadingSince = 0L; private var playingSince = 0L
    private val progress = LinkedHashMap<String, Pair<Double, Double>>()
    private val okIds = LinkedHashSet<String>(); private val deadIds = LinkedHashSet<String>()
    private val skipDismissed = HashSet<Int>()
    private var filled = false; private var scrubbing = false; private var closed = false; private var pausedByUs = false
    private val ui = Handler(Looper.getMainLooper())

    private lateinit var video: FrameLayout; private lateinit var controls: FrameLayout
    private lateinit var title: TextView; private lateinit var sub: TextView; private lateinit var note: TextView; private lateinit var retry: TextView
    private lateinit var playB: ImageButton; private lateinit var backB: ImageButton; private lateinit var fwdB: ImageButton; private lateinit var fillB: ImageButton
    private lateinit var nextB: TextView; private lateinit var time: TextView; private lateinit var left: TextView; private lateinit var livePill: TextView; private lateinit var gap: View
    private lateinit var slider: SeekBar; private lateinit var spinner: ProgressBar
    private lateinit var skipCard: LinearLayout; private lateinit var skipText: TextView

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        items = payload.optJSONArray("items") ?: JSONArray()
        if (done == null || items.length() == 0) { closed = true; finish(); return } // Android restarted the app behind the player
        open = this
        kind = payload.optString("kind"); live = payload.optBoolean("live")
        payload.optJSONArray("alts")?.let { a -> for (i in 0 until a.length()) alts.add(a.getJSONObject(i)) }
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        if (Build.VERSION.SDK_INT >= 28) window.attributes = window.attributes.apply { layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES }
        build()
        hideBars()
        begin(carryOn.coerceIn(0, items.length() - 1))
        ui.post(ticker)
    }
    private fun hideBars() {
        WindowCompat.setDecorFitsSystemWindows(window, false)
        WindowInsetsControllerCompat(window, window.decorView).apply { systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE; hide(WindowInsetsCompat.Type.systemBars()) }
    }
    override fun onWindowFocusChanged(hasFocus: Boolean) { super.onWindowFocusChanged(hasFocus); if (hasFocus) hideBars() }

    // ───────── Playing ─────────
    private val hasNext get() = kind == "episode" && index + 1 < items.length()
    private val id get() = item.optString("id")
    private fun str(o: JSONObject, k: String) = if (o.isNull(k)) "" else o.optString(k)

    private fun begin(i: Int) {
        index = i; item = items.getJSONObject(i)
        triedOther = false; triedFallback = false; reconnects = 0
        title.text = str(item, "title"); sub.text = str(item, "subtitle"); sub.visibility = if (sub.text.isEmpty()) View.GONE else View.VISIBLE
        nextB.show(hasNext); skipCard.show(false); note.show(false); retry.show(false)
        load(item.optString("url"), item.optDouble("startAt", 0.0).takeIf { it > 0 } ?: 0.0)
        showControls()
    }
    private fun load(u: String, startAt: Double, vlc: Boolean = u.substringBefore('?').substringAfterLast('.').lowercase() in VLC_FIRST) {
        url = u
        if (engine == null || vlc != usingVlc) {
            engine?.stop(); video.removeAllViews()
            val lang = if (payload.isNull("audioLang")) "en" else payload.optString("audioLang", "en").ifEmpty { null }
            val buffer = payload.optString("buffer", "balanced")
            val e = if (vlc) VlcEngine(this, buffer, lang) else ExoEngine(this, buffer, live, lang)
            video.addView(e.view, FrameLayout.LayoutParams(-1, -1))
            e.onState = { s, why, msg -> if (!closed) changed(s, why, msg) }
            e.fill(filled)
            engine = e; usingVlc = vlc
        }
        loadingSince = SystemClock.uptimeMillis(); state = St.LOADING; spinner.show(true)
        log("load")
        engine?.load(u, startAt)
    }
    private fun log(what: String) { if (BuildConfig.DEBUG) Log.i(MainActivity.TAG, "PLAYER $what ${if (usingVlc) "vlc" else "exo"} ${url.substringAfterLast('/')} t=${engine?.time ?: 0.0}") }

    private fun changed(s: St, why: Why, msg: String) {
        if (s != state) log(s.name.lowercase() + (if (s == St.FAILED) "($why)" else ""))
        when (s) {
            St.PLAYING -> {
                if (state != St.PLAYING) { playingSince = SystemClock.uptimeMillis(); spinner.show(false); note.show(false); retry.show(false); scheduleHide() }
                state = s; if (live) okIds.add(id)
            }
            St.PAUSED -> { state = s; spinner.show(false) }
            St.LOADING -> { if (state != s) loadingSince = SystemClock.uptimeMillis(); state = s; spinner.show(true) }
            St.ENDED -> {
                if (live) { recover(Why.OTHER, "The stream dropped"); return }
                record(true)
                if (hasNext && payload.optBoolean("autoplayNext", true)) begin(index + 1) else close()
            }
            St.FAILED -> recover(why, msg)
        }
        icon()
    }

    /** Something went wrong: try again, then the other player, then the other format, then another copy of the channel. */
    private fun recover(why: Why, msg: String) {
        val pos = engine?.time ?: 0.0
        if (state == St.PLAYING && SystemClock.uptimeMillis() - playingSince > 60000) reconnects = 0 // it had been fine for a while
        if (live && why == Why.OTHER && state == St.PLAYING && reconnects < 6) { reconnects++; say("Reconnecting…"); load(url, 0.0, usingVlc); return }
        if (!triedOther && why != Why.HTTP) { triedOther = true; load(url, if (live) 0.0 else maxOf(pos, item.optDouble("startAt", 0.0).takeIf { it > 0 } ?: 0.0), !usingVlc); return }
        val fb = str(item, "fallback")
        if (!triedFallback && fb.isNotEmpty()) { triedFallback = true; triedOther = false; load(fb, 0.0); return }
        if (live) {
            deadIds.add(id); okIds.remove(id)
            alts.removeFirstOrNull()?.let { a ->
                item = JSONObject(item.toString()).put("id", a.optString("id")).put("url", a.optString("url")).put("fallback", str(a, "fallback"))
                triedOther = false; triedFallback = false; reconnects = 0
                say("That feed isn't working. Trying another copy of this channel…")
                load(item.optString("url"), 0.0); return
            }
        }
        state = St.FAILED; spinner.show(false)
        say("This couldn't be played.\n$msg"); retry.show(true); showControls()
    }
    private fun say(s: String) { note.text = s; note.show(true) }

    private val ticker = object : Runnable {
        override fun run() { if (closed) return; tick(); ui.postDelayed(this, 500) }
    }
    private fun tick() {
        val e = engine ?: return; val t = e.time; val d = e.duration
        val vod = !live && d > 0
        if (vod && !scrubbing) { slider.progress = (t / d * 1000).toInt(); time.text = clock(t); left.text = "-" + clock(maxOf(0.0, d - t)) }
        for (v in listOf(slider, time, left, backB, fwdB)) v.show(vod)
        livePill.show(live); gap.show(!vod)
        if (t > 0 && vod) progress[id] = t to d
        // Credits: near the end of an episode with another one after it.
        val credits = hasNext && d > 0 && t > 60 && d - t <= maxOf(120.0, d / 20) && index !in skipDismissed && state == St.PLAYING && !pip()
        if (credits && skipCard.visibility != View.VISIBLE) skipText.text = "Up next · " + str(items.getJSONObject(index + 1), "subtitle").substringAfterLast(" · ") + " · " + str(items.getJSONObject(index + 1), "title")
        skipCard.show(credits)
        // Stuck loading: treat it as a failure so the next option gets a go.
        if (state == St.LOADING && SystemClock.uptimeMillis() - loadingSince > (if (live) 15000 else 30000)) { loadingSince = SystemClock.uptimeMillis(); recover(Why.OTHER, "The stream stopped responding") }
    }
    private fun record(completed: Boolean = false) { val e = engine ?: return; val d = e.duration; if (!live && d > 0) progress[id] = (if (completed) d else e.time) to d }

    private fun close() {
        if (closed) return
        record(); closed = true; if (open === this) open = null
        log("closed")
        ui.removeCallbacksAndMessages(null)
        engine?.stop(); engine = null
        val out = JSONObject().put("index", index).put("okIds", JSONArray(okIds)).put("deadIds", JSONArray(deadIds))
            .put("progress", JSONArray().also { a -> progress.forEach { (k, v) -> a.put(JSONObject().put("id", k).put("position", v.first).put("duration", v.second)) } })
        done?.invoke(out.toString()); done = null
        finish()
    }

    // ───────── Picture in picture, background ─────────
    private fun pip() = Build.VERSION.SDK_INT >= 26 && isInPictureInPictureMode
    private val canPip get() = Build.VERSION.SDK_INT >= 26 && packageManager.hasSystemFeature(PackageManager.FEATURE_PICTURE_IN_PICTURE)
    private fun enterPip() { if (Build.VERSION.SDK_INT >= 26 && canPip) try { enterPictureInPictureMode(PictureInPictureParams.Builder().setAspectRatio(Rational(16, 9)).build()) } catch (e: Exception) { } }
    override fun onUserLeaveHint() { super.onUserLeaveHint(); if (state == St.PLAYING && !closed) enterPip() }
    override fun onPictureInPictureModeChanged(on: Boolean, c: Configuration) { super.onPictureInPictureModeChanged(on, c); controls.alpha = 0f; controls.show(!on) }
    override fun onStart() { super.onStart(); if (pausedByUs) { pausedByUs = false; engine?.play() } }
    override fun onStop() { super.onStop(); if (closed) return; if (pip()) close() else if (engine?.playing == true) { pausedByUs = live; engine?.pause() } }
    override fun onDestroy() {
        // Android is only rebuilding the screen (a display setting changed, say): carry on from the same spot in the new one.
        if (isChangingConfigurations && !closed) {
            record(); progress[id]?.let { item.put("startAt", it.first) }
            log("rebuilt"); carryOn = index; closed = true; if (open === this) open = null
            ui.removeCallbacksAndMessages(null); engine?.stop(); engine = null
        } else close()
        super.onDestroy()
    }
    @Deprecated("Deprecated in Java") override fun onBackPressed() = close()

    // ───────── Controls ─────────
    private fun View.show(on: Boolean) { val v = if (on) View.VISIBLE else View.GONE; if (visibility != v) visibility = v }
    private fun icon() = playB.setImageResource(if (state == St.PLAYING) R.drawable.ic_pause else R.drawable.ic_play)
    private val hide = Runnable { if (state == St.PLAYING && !scrubbing) controls.animate().alpha(0f).setDuration(250).withEndAction { if (controls.alpha == 0f) controls.show(false) }.start() }
    private fun scheduleHide() { ui.removeCallbacks(hide); ui.postDelayed(hide, 4000) }
    private fun showControls() { if (pip()) return; controls.animate().cancel(); controls.show(true); controls.alpha = 1f; scheduleHide() }
    private fun toggle() { val e = engine ?: return; if (e.playing) e.pause() else e.play(); showControls() }
    private fun skip(s: Int) { engine?.let { it.seek(it.time + s) }; showControls() }
    private fun toggleFill() { filled = !filled; engine?.fill(filled); fillB.setImageResource(if (filled) R.drawable.ic_fit else R.drawable.ic_fill); showControls() }
    private fun next() { record(true); if (hasNext) begin(index + 1) }
    private fun clock(s: Double): String { val t = maxOf(0, s.toInt()); val h = t / 3600; return if (h > 0) String.format(Locale.US, "%d:%02d:%02d", h, t % 3600 / 60, t % 60) else String.format(Locale.US, "%d:%02d", t / 60, t % 60) }

    private fun pickTracks() {
        val all = engine?.tracks() ?: emptyList()
        val b = AlertDialog.Builder(this, android.R.style.Theme_Material_Dialog_Alert).setTitle("Audio and subtitles")
        if (all.isEmpty()) b.setMessage("There's only one soundtrack here, and no subtitles.").setPositiveButton("OK", null)
        else b.setItems(all.map { (if (it.on) "✓  " else "     ") + it.group + ": " + it.label }.toTypedArray()) { _, i -> all[i].pick() }
        b.show()
    }
    private fun tv() {
        AlertDialog.Builder(this, android.R.style.Theme_Material_Dialog_Alert).setTitle("Watch on your TV")
            .setMessage("Android shows the whole phone screen on your TV. Pick the TV on the next screen, then come back here.\n\nOn a Samsung phone it's called Smart View. The TV or stick needs to support screen mirroring.")
            .setPositiveButton("Find my TV") { _, _ -> try { startActivity(Intent(Settings.ACTION_CAST_SETTINGS)) } catch (e: Exception) { startActivity(Intent(Settings.ACTION_SETTINGS)) } }
            .setNegativeButton("Cancel", null).show()
    }

    // ───────── Layout ─────────
    private fun dp(v: Int) = TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v.toFloat(), resources.displayMetrics).toInt()
    private fun pill(color: Int, r: Int) = GradientDrawable().apply { setColor(color); cornerRadius = dp(r).toFloat() }
    private fun text(size: Float, color: Int = Color.WHITE, bold: Boolean = false) = TextView(this).apply { setTextSize(TypedValue.COMPLEX_UNIT_SP, size); setTextColor(color); if (bold) typeface = Typeface.DEFAULT_BOLD }
    private fun button(icon: Int, label: String, size: Int, bg: Int, tap: () -> Unit) = ImageButton(this).apply {
        setImageResource(icon); background = pill(bg, size / 2); contentDescription = label; scaleType = android.widget.ImageView.ScaleType.CENTER_INSIDE
        val p = dp(if (size == 58) 11 else size / 4); setPadding(p, p, p, p); setOnClickListener { tap() }
    }
    private fun row() = LinearLayout(this).apply { gravity = Gravity.CENTER_VERTICAL }
    private fun LinearLayout.put(v: View, w: Int, h: Int, weight: Float = 0f, start: Int = 0) = addView(v, LinearLayout.LayoutParams(w, h, weight).apply { marginStart = dp(start) })

    @SuppressLint("ClickableViewAccessibility")
    private fun build() {
        val root = FrameLayout(this).apply { setBackgroundColor(Color.BLACK) }
        video = FrameLayout(this); root.addView(video, FrameLayout.LayoutParams(-1, -1))
        // Taps are caught on a layer that's always there, so the buttons can always be brought back.
        val touch = View(this); root.addView(touch, FrameLayout.LayoutParams(-1, -1))
        val taps = GestureDetector(this, object : GestureDetector.SimpleOnGestureListener() {
            override fun onDown(e: MotionEvent) = true
            override fun onSingleTapConfirmed(e: MotionEvent): Boolean { if (controls.visibility == View.VISIBLE && controls.alpha > .5f) { ui.removeCallbacks(hide); hide.run() } else showControls(); return true }
            override fun onDoubleTap(e: MotionEvent): Boolean {
                // Buttons hidden: a double tap brings them back first. Buttons showing: it skips 10 seconds (not on live TV).
                if (controls.visibility != View.VISIBLE || controls.alpha < .5f || live) showControls() else skip(if (e.x < root.width / 2) -10 else 10)
                return true
            }
        })
        val pinch = ScaleGestureDetector(this, object : ScaleGestureDetector.SimpleOnScaleGestureListener() {
            override fun onScaleEnd(d: ScaleGestureDetector) { }
            override fun onScale(d: ScaleGestureDetector): Boolean { if ((d.scaleFactor > 1.12f && !filled) || (d.scaleFactor < .88f && filled)) { toggleFill(); return true }; return false }
        })
        touch.setOnTouchListener { _, e -> pinch.onTouchEvent(e); if (!pinch.isInProgress) taps.onTouchEvent(e); true }

        controls = FrameLayout(this); root.addView(controls, FrameLayout.LayoutParams(-1, -1))
        fun shade(o: GradientDrawable.Orientation, a: Int) = View(this).apply { background = GradientDrawable(o, intArrayOf(Color.argb(a, 0, 0, 0), Color.TRANSPARENT)); isClickable = false }
        controls.addView(shade(GradientDrawable.Orientation.TOP_BOTTOM, 190), FrameLayout.LayoutParams(-1, dp(120), Gravity.TOP))
        controls.addView(shade(GradientDrawable.Orientation.BOTTOM_TOP, 205), FrameLayout.LayoutParams(-1, dp(150), Gravity.BOTTOM))
        val safe = FrameLayout(this); controls.addView(safe, FrameLayout.LayoutParams(-1, -1))

        val top = row()
        top.put(button(R.drawable.ic_close, "Close", 44, GLASS) { close() }, dp(44), dp(44))
        title = text(18f, bold = true).apply { maxLines = 1; ellipsize = android.text.TextUtils.TruncateAt.END }; sub = text(13f, PALE).apply { maxLines = 1; ellipsize = android.text.TextUtils.TruncateAt.END }
        top.put(LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; addView(title); addView(sub) }, 0, -2, 1f, 14)
        top.put(button(R.drawable.ic_tv, "Watch on your TV", 44, GLASS) { tv() }, dp(44), dp(44), 0f, 14)
        if (canPip) top.put(button(R.drawable.ic_pip, "Picture in picture", 44, GLASS) { enterPip() }, dp(44), dp(44), 0f, 12)
        safe.addView(top, FrameLayout.LayoutParams(-1, -2, Gravity.TOP).apply { setMargins(dp(16), dp(12), dp(16), 0) })

        val mid = row()
        backB = button(R.drawable.ic_back10, "Back 10 seconds", 58, GLASS) { skip(-10) }; fwdB = button(R.drawable.ic_fwd10, "Forward 10 seconds", 58, GLASS) { skip(10) }
        playB = button(R.drawable.ic_pause, "Play or pause", 78, RED) { toggle() }
        mid.put(backB, dp(58), dp(58)); mid.put(playB, dp(78), dp(78), 0f, 44); mid.put(fwdB, dp(58), dp(58), 0f, 44)
        safe.addView(mid, FrameLayout.LayoutParams(-2, -2, Gravity.CENTER))

        val bottom = row()
        livePill = text(12f, bold = true).apply { text = "LIVE"; background = pill(RED, 6); setPadding(dp(8), dp(3), dp(8), dp(3)) }
        gap = View(this); time = text(13f, bold = true); left = text(13f, bold = true)
        slider = SeekBar(this).apply {
            max = 1000; progressTintList = ColorStateList.valueOf(RED); thumbTintList = ColorStateList.valueOf(Color.WHITE); progressBackgroundTintList = ColorStateList.valueOf(Color.WHITE)
            setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
                override fun onProgressChanged(b: SeekBar, p: Int, user: Boolean) { if (user) time.text = clock(p / 1000.0 * (engine?.duration ?: 0.0)) }
                override fun onStartTrackingTouch(b: SeekBar) { scrubbing = true; ui.removeCallbacks(hide) }
                override fun onStopTrackingTouch(b: SeekBar) { scrubbing = false; engine?.let { it.seek(b.progress / 1000.0 * it.duration) }; scheduleHide() }
            })
        }
        nextB = text(14f, bold = true).apply { text = "Next episode"; gravity = Gravity.CENTER; background = pill(GLASS, 22); setPadding(dp(16), 0, dp(16), 0); setOnClickListener { next() } }
        fillB = button(R.drawable.ic_fill, "Fill the screen", 44, Color.TRANSPARENT) { toggleFill() }
        bottom.put(livePill, -2, -2); bottom.put(gap, 0, 1, 1f); bottom.put(time, -2, -2); bottom.put(slider, 0, dp(44), 1f, 4); bottom.put(left, -2, -2, 0f, 4)
        bottom.put(nextB, -2, dp(44), 0f, 14); bottom.put(button(R.drawable.ic_tracks, "Audio and subtitles", 44, Color.TRANSPARENT) { pickTracks() }, dp(44), dp(44), 0f, 10); bottom.put(fillB, dp(44), dp(44), 0f, 6)
        safe.addView(bottom, FrameLayout.LayoutParams(-1, -2, Gravity.BOTTOM).apply { setMargins(dp(20), 0, dp(20), dp(12)) })

        spinner = ProgressBar(this).apply { indeterminateTintList = ColorStateList.valueOf(Color.WHITE); isClickable = false }
        root.addView(spinner, FrameLayout.LayoutParams(dp(104), dp(104), Gravity.CENTER))
        note = text(15f, bold = true).apply { gravity = Gravity.CENTER; background = pill(Color.argb(153, 0, 0, 0), 12); setPadding(dp(16), dp(10), dp(16), dp(10)); maxWidth = dp(460) }
        root.addView(note, FrameLayout.LayoutParams(-2, -2, Gravity.CENTER).apply { topMargin = dp(100) })
        retry = text(15f, bold = true).apply { text = "Try again"; gravity = Gravity.CENTER; background = pill(RED, 22); setPadding(dp(22), 0, dp(22), 0)
            setOnClickListener { show(false); note.show(false); triedOther = false; triedFallback = false; load(item.optString("url"), progress[this@PlayerActivity.id]?.first ?: 0.0) } }
        root.addView(retry, FrameLayout.LayoutParams(-2, dp(44), Gravity.CENTER).apply { topMargin = dp(190) })

        skipCard = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; background = pill(Color.argb(235, 8, 24, 42), 16); setPadding(dp(16), dp(14), dp(16), dp(14)) }
        skipText = text(12f, PALE, true); skipCard.addView(skipText)
        val r = row()
        r.put(text(14f, bold = true).apply { text = "Keep watching"; gravity = Gravity.CENTER; setPadding(dp(10), 0, dp(10), 0); setOnClickListener { skipDismissed.add(index); skipCard.show(false) } }, -2, dp(44))
        r.put(text(15f, bold = true).apply { text = "Skip to next episode"; gravity = Gravity.CENTER; background = pill(RED, 22); setPadding(dp(18), 0, dp(18), 0); setOnClickListener { next() } }, -2, dp(44), 0f, 10)
        skipCard.addView(r, LinearLayout.LayoutParams(-2, -2).apply { topMargin = dp(8) })
        root.addView(skipCard, FrameLayout.LayoutParams(-2, -2, Gravity.BOTTOM or Gravity.END).apply { setMargins(0, 0, dp(28), dp(78)) })
        for (v in listOf(note, retry, skipCard, nextB)) v.show(false)

        setContentView(root)
        ViewCompat.setOnApplyWindowInsetsListener(root) { _, i -> val c = i.getInsets(WindowInsetsCompat.Type.displayCutout()); safe.setPadding(c.left, c.top, c.right, c.bottom); i }
    }
}
