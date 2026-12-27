package com.iptvplayer.tv

import android.app.Activity
import android.app.AlertDialog
import android.content.Intent
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.net.wifi.WifiManager
import android.os.Build
import android.os.Bundle
import android.os.PowerManager
import android.os.Handler
import android.os.Looper
import android.util.TypedValue
import android.view.Gravity
import android.view.KeyEvent
import android.view.View
import android.view.WindowManager
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.TextView
import androidx.annotation.OptIn
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.TrackSelectionOverride
import androidx.media3.common.Tracks
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.okhttp.OkHttpDataSource
import okhttp3.ConnectionPool
import okhttp3.OkHttpClient
import java.util.concurrent.TimeUnit
import androidx.media3.exoplayer.DefaultLoadControl
import androidx.media3.exoplayer.DefaultRenderersFactory
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.media3.ui.AspectRatioFrameLayout
import androidx.media3.ui.PlayerView
import org.json.JSONArray
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.concurrent.Executors
import java.net.InetAddress
import java.net.Socket
import javax.net.SocketFactory
import android.app.ActivityManager

/**
 * Full-screen player (Media3/ExoPlayer: HLS, MPEG-TS, MKV, MP4, AC-3/E-AC-3 via the Fire TV's decoders).
 *
 * Remote: ▲/▼ change channel (live) · ◀/▶ seek (films/episodes) · OK show info or pause · ☰ audio/subtitles/aspect · Back exit.
 */
/** Sockets with a large receive window, so high-bitrate streams keep up over Wi-Fi with some latency. */
object BigBufferSockets : SocketFactory() {
    private val base = SocketFactory.getDefault()
    private fun tune(s: Socket): Socket { try { s.receiveBufferSize = 2 * 1024 * 1024; s.tcpNoDelay = true } catch (e: Exception) { }; return s }
    override fun createSocket(): Socket = tune(base.createSocket())
    override fun createSocket(host: String?, port: Int): Socket = tune(base.createSocket(host, port))
    override fun createSocket(host: String?, port: Int, localHost: InetAddress?, localPort: Int): Socket = tune(base.createSocket(host, port, localHost, localPort))
    override fun createSocket(host: InetAddress?, port: Int): Socket = tune(base.createSocket(host, port))
    override fun createSocket(address: InetAddress?, port: Int, localAddress: InetAddress?, localPort: Int): Socket = tune(base.createSocket(address, port, localAddress, localPort))
}

@OptIn(UnstableApi::class)
class PlayerActivity : Activity() {
    companion object {
        /** True while something is playing: background downloads wait so they don't steal bandwidth. */
        @Volatile var playing = false
    }
    private lateinit var player: ExoPlayer
    private lateinit var view: PlayerView
    private lateinit var info: LinearLayout
    private lateinit var infoTitle: TextView
    private lateinit var infoSub: TextView
    private lateinit var infoEpg: TextView
    private lateinit var progressRow: LinearLayout
    private lateinit var progress: ProgressBar
    private lateinit var timeText: TextView
    private lateinit var status: TextView
    private lateinit var spinner: ProgressBar
    private lateinit var nextCard: TextView

    private val ui = Handler(Looper.getMainLooper())
    private val io = Executors.newSingleThreadExecutor()
    private var creds: Creds? = null
    private lateinit var kind: String
    private lateinit var items: JSONArray
    private var index = 0
    private var liveFormat = "ts"
    private var tz: String? = null
    private var autoplayNext = true
    private var countdownSecs = 10
    private var usingFallback = false
    private var retries = 0
    private val results = LinkedHashMap<String, JSONObject>()
    private var countdown = -1
    private var aspectMode = 0
    private val fmt = SimpleDateFormat("HH:mm", Locale.getDefault())

    /** "fast" starts quickest, "max" waits longest but stutters least; "balanced" is the default. */
    private var bufferLevel = "balanced"
    private var rebuffers = 0
    private var uhdStalls = 0; private var uhdStallAt = 0L
    private var firstRebufferAt = 0L
    private var wasReady = false
    private var autoSwitchedToHls = false
    private var serversTried = 0
    private var limitChecked = false
    /** "Skip credits" prompt: shown near the end of an episode when there's a next one. */
    private var skipShown = false
    private var skipDismissed = false
    /** Live feeds that failed (reported back so the app hides them) and ones that played fine. */
    private val deadIds = LinkedHashSet<String>()
    private val okIds = LinkedHashSet<String>()

    private val isLive get() = kind == "live"
    private val seekable get() = !isLive

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        creds = Servers.creds(this)
        val p = JSONObject(intent.getStringExtra("payload") ?: "{}")
        kind = p.optString("kind", "live")
        items = p.optJSONArray("items") ?: JSONArray()
        index = p.optInt("index", 0).coerceIn(0, maxOf(0, items.length() - 1))
        liveFormat = p.optString("format", "ts")
        tz = p.optString("tz").ifEmpty { null }
        autoplayNext = p.optBoolean("autoplayNext", true)
        countdownSecs = p.optInt("countdown", 10)
        bufferLevel = p.optString("buffer", "balanced")
        buildUi()

        keepNetworkAwake()
        // One pooled HTTP client: connections are kept alive and reused, so segments and channel
        // changes don't pay for a new connection each time.
        val client = OkHttpClient.Builder()
            .connectTimeout(8, TimeUnit.SECONDS).readTimeout(15, TimeUnit.SECONDS)
            .retryOnConnectionFailure(true).followRedirects(true).followSslRedirects(true)
            .connectionPool(ConnectionPool(8, 5, TimeUnit.MINUTES))
            .socketFactory(BigBufferSockets)
            .build()
        val http = OkHttpDataSource.Factory(client).setUserAgent(USER_AGENT)
        // How long to hold before starting, and before resuming after a stall. Longer = fewer repeat stutters.
        val (startMs, resumeMs) = when (bufferLevel) { "fast" -> 1000 to 2500; "max" -> 4000 to 9000; else -> 2000 to 5000 }
        // Cap the buffer by memory: a Firestick has little RAM, and an oversized buffer causes stutter of its own.
        val memMb = (getSystemService(ACTIVITY_SERVICE) as ActivityManager).largeMemoryClass
        val capBytes = (memMb / 3).coerceIn(32, 96) * 1024 * 1024
        val load = DefaultLoadControl.Builder()
            .setBufferDurationsMs(if (isLive) 15000 else 30000, if (isLive) 45000 else 75000, startMs, resumeMs)
            .setTargetBufferBytes(capBytes)
            .setPrioritizeTimeOverSizeThresholds(true)
            .setBackBuffer(if (isLive) 0 else 10000, false)
            .build()
        val renderers = DefaultRenderersFactory(this).setEnableDecoderFallback(true)
        player = ExoPlayer.Builder(this, renderers)
            .setMediaSourceFactory(DefaultMediaSourceFactory(http))
            .setLoadControl(load)
            .build()
        // Films and series often carry several languages, and the first one isn't always English: ask for English by name.
        player.trackSelectionParameters = player.trackSelectionParameters.buildUpon().setPreferredAudioLanguages("en").build()
        view.player = player
        player.addListener(listener)
        playCurrent(p.optDouble("startAt", 0.0))
    }

    // ───────── Network: keep Wi-Fi at full performance while watching ─────────

    private var wifiLock: WifiManager.WifiLock? = null
    private var wakeLock: PowerManager.WakeLock? = null

    @Suppress("DEPRECATION")
    private fun keepNetworkAwake() {
        try {
            val wm = applicationContext.getSystemService(WIFI_SERVICE) as WifiManager
            val mode = if (Build.VERSION.SDK_INT >= 29) WifiManager.WIFI_MODE_FULL_LOW_LATENCY else WifiManager.WIFI_MODE_FULL_HIGH_PERF
            wifiLock = wm.createWifiLock(mode, "iptvplayer:playback").apply { setReferenceCounted(false); acquire() }
        } catch (e: Exception) { }
        try {
            val pm = getSystemService(POWER_SERVICE) as PowerManager
            wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "iptvplayer:playback").apply { setReferenceCounted(false); acquire(6 * 3600_000L) }
        } catch (e: Exception) { }
    }

    private fun releaseNetwork() {
        try { wifiLock?.release() } catch (e: Exception) { }
        try { wakeLock?.release() } catch (e: Exception) { }
    }

    /** If a stream sits buffering too long without an error (common with IPTV servers), reconnect. */
    private val stallCheck = Runnable {
        if (player.playbackState == Player.STATE_BUFFERING && player.playWhenReady) {
            if (retries == 2) checkConnectionLimit(false)
            if (retries >= 2 && tryNextServer()) return@Runnable
            if (isLive && retries >= 3 && tryAltFeed()) return@Runnable
            if (retries < 6) {
                retries++
                setStatus("Reconnecting… (attempt $retries)", true)
                playCurrent(if (seekable) player.currentPosition / 1000.0 else 0.0, usingFallback)
            }
        }
    }

    // ───────── UI ─────────

    private fun dp(v: Float) = TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v, resources.displayMetrics)
    private fun text(size: Float, color: Int = Color.WHITE, bold: Boolean = false) = TextView(this).apply {
        setTextSize(TypedValue.COMPLEX_UNIT_SP, size); setTextColor(color)
        if (bold) typeface = Typeface.DEFAULT_BOLD
        setShadowLayer(6f, 0f, 1f, Color.BLACK)
    }
    private fun panel(radius: Float, color: Int) = GradientDrawable().apply { cornerRadius = dp(radius); setColor(color) }

    private fun buildUi() {
        val root = FrameLayout(this)
        root.setBackgroundColor(Color.BLACK)
        view = PlayerView(this).apply {
            useController = false
            setShutterBackgroundColor(Color.BLACK)
            keepScreenOn = true
            resizeMode = AspectRatioFrameLayout.RESIZE_MODE_FIT
        }
        root.addView(view, FrameLayout.LayoutParams(-1, -1))

        info = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(28f).toInt(), dp(18f).toInt(), dp(28f).toInt(), dp(18f).toInt())
            background = GradientDrawable(GradientDrawable.Orientation.BOTTOM_TOP, intArrayOf(Color.argb(235, 0, 0, 0), Color.argb(0, 0, 0, 0)))
        }
        infoTitle = text(24f, bold = true)
        infoSub = text(14f, Color.rgb(200, 200, 196))
        infoEpg = text(15f, Color.rgb(226, 35, 42))
        progressRow = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER_VERTICAL }
        progress = ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal).apply {
            max = 1000
            progressTintList = android.content.res.ColorStateList.valueOf(Color.rgb(226, 35, 42))
        }
        timeText = text(14f, Color.rgb(220, 220, 216)).apply { setPadding(dp(14f).toInt(), 0, 0, 0) }
        progressRow.addView(progress, LinearLayout.LayoutParams(0, dp(6f).toInt(), 1f))
        progressRow.addView(timeText)
        val hint = text(12f, Color.rgb(150, 150, 146))
        info.addView(infoTitle); info.addView(infoSub); info.addView(infoEpg)
        info.addView(progressRow, LinearLayout.LayoutParams(-1, -2).apply { topMargin = dp(10f).toInt() })
        info.addView(hint, LinearLayout.LayoutParams(-2, -2).apply { topMargin = dp(8f).toInt() })
        root.addView(info, FrameLayout.LayoutParams(-1, -2, Gravity.BOTTOM))
        hint.text = if (kind == "live") "▲ ▼  change channel     OK  info     ☰  audio · subtitles · picture     BACK  exit"
                    else "◀ ▶  rewind / forward     OK  pause     ☰  audio · subtitles · picture     BACK  exit"

        val center = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; gravity = Gravity.CENTER }
        spinner = ProgressBar(this).apply { indeterminateTintList = android.content.res.ColorStateList.valueOf(Color.rgb(226, 35, 42)) }
        status = text(16f, Color.rgb(220, 220, 216)).apply { gravity = Gravity.CENTER; setPadding(0, dp(12f).toInt(), 0, 0) }
        center.addView(spinner, LinearLayout.LayoutParams(dp(56f).toInt(), dp(56f).toInt()))
        center.addView(status)
        root.addView(center, FrameLayout.LayoutParams(-2, -2, Gravity.CENTER))

        nextCard = text(17f, bold = true).apply {
            background = panel(18f, Color.argb(240, 14, 16, 19))
            setPadding(dp(22f).toInt(), dp(16f).toInt(), dp(22f).toInt(), dp(16f).toInt())
            visibility = View.GONE
        }
        root.addView(nextCard, FrameLayout.LayoutParams(-2, -2, Gravity.BOTTOM or Gravity.END).apply { setMargins(0, 0, dp(32f).toInt(), dp(120f).toInt()) })
        setContentView(root)
    }

    private val hideInfo = Runnable { if (player.isPlaying) info.animate().alpha(0f).setDuration(250).start() }
    private fun showInfo(ms: Long = 4000) {
        info.animate().cancel(); info.alpha = 1f
        ui.removeCallbacks(hideInfo); ui.postDelayed(hideInfo, ms)
    }

    private val ticker = object : Runnable {
        override fun run() {
            if (seekable) {
                val d = player.duration; val pos = player.currentPosition
                if (d > 0) { progress.progress = (pos * 1000 / d).toInt(); timeText.text = "${clock(pos)} / ${clock(d)}" }
                record()
                checkCredits(d, pos)
            }
            ui.postDelayed(this, 1000)
        }
    }

    private fun clock(ms: Long): String {
        val s = ms / 1000; val h = s / 3600; val m = (s % 3600) / 60; val x = s % 60
        return if (h > 0) String.format(Locale.US, "%d:%02d:%02d", h, m, x) else String.format(Locale.US, "%d:%02d", m, x)
    }

    private fun setStatus(msg: String?, busy: Boolean) {
        status.text = msg ?: ""
        status.visibility = if (msg == null) View.GONE else View.VISIBLE
        spinner.visibility = if (busy) View.VISIBLE else View.GONE
    }

    // ───────── Playback ─────────

    private fun current(): JSONObject = items.optJSONObject(index) ?: JSONObject()

    private fun urlFor(it: JSONObject, fallback: Boolean): String? {
        val c = creds ?: return null
        val fmtWanted = if (fallback) (if (liveFormat == "m3u8") "ts" else "m3u8") else liveFormat
        return when (kind) {
            "live" -> Xtream.liveUrl(c, it.optLong("id"), fmtWanted)
            "catchup" -> Xtream.catchupUrl(c, it.optLong("id"), it.optLong("start"), it.optLong("end"), tz, fmtWanted)
            "movie" -> Xtream.movieUrl(c, it.optLong("id"), it.optString("ext"))
            else -> Xtream.episodeUrl(c, it.optString("id"), it.optString("ext"))
        }
    }

    private fun playCurrent(startAtSec: Double = 0.0, fallback: Boolean = false) {
        val it = current()
        usingFallback = fallback
        countdown = -1; nextCard.visibility = View.GONE; skipShown = false; skipDismissed = false
        infoTitle.text = buildString {
            if (isLive && it.has("number") && !it.isNull("number")) append(it.optString("number")).append("  ")
            append(it.optString("title"))
        }
        infoSub.text = it.optString("subtitle")
        infoEpg.text = ""
        progressRow.visibility = if (seekable) View.VISIBLE else View.GONE
        showInfo(if (isLive) 3500 else 4000)
        setStatus(null, true)
        val url = urlFor(it, fallback) ?: run { setStatus("You're signed out. Go back and sign in again.", false); return }
        val item = MediaItem.Builder().setUri(url)
        // HLS live: sit a little behind the live edge so there's always a few seconds already downloaded.
        if (isLive) item.setLiveConfiguration(MediaItem.LiveConfiguration.Builder()
            .setTargetOffsetMs(when (bufferLevel) { "fast" -> 6000L; "max" -> 15000L; else -> 10000L })
            .setMinPlaybackSpeed(0.98f).setMaxPlaybackSpeed(1.02f).build())
        wasReady = false
        ui.removeCallbacks(stallCheck)
        player.setMediaItem(item.build())
        player.prepare()
        if (startAtSec > 0) player.seekTo((startAtSec * 1000).toLong())
        player.playWhenReady = true
        if (isLive) loadEpg(it.optLong("id"))
        ui.removeCallbacks(ticker); ui.post(ticker)
    }

    private fun loadEpg(streamId: Long) {
        val c = creds ?: return
        val idx = index
        io.execute {
            val list = Xtream.shortEpg(c, streamId, 4)
            val now = System.currentTimeMillis()
            val cur = list.firstOrNull { it.first <= now && it.second > now }
            val nxt = list.firstOrNull { it.first > now }
            val txt = buildString {
                if (cur != null) append("NOW  ").append(fmt.format(Date(cur.first))).append("  ").append(cur.third)
                if (nxt != null) { if (isNotEmpty()) append("\n"); append("NEXT  ").append(fmt.format(Date(nxt.first))).append("  ").append(nxt.third) }
            }
            ui.post { if (idx == index) infoEpg.text = txt }
        }
    }

    private val listener = object : Player.Listener {
        override fun onPlaybackStateChanged(state: Int) {
            when (state) {
                Player.STATE_BUFFERING -> {
                    setStatus(if (retries > 0) "Reconnecting…" else null, true)
                    ui.removeCallbacks(stallCheck)
                    ui.postDelayed(stallCheck, if (isLive) 7000L else 15000L)
                    if (wasReady) onRebuffer()
                }
                Player.STATE_READY -> { retries = 0; wasReady = true; ui.removeCallbacks(stallCheck); setStatus(null, false); if (isLive) okIds.add(current().optString("id")) }
                Player.STATE_ENDED -> onEnded()
                else -> {}
            }
        }
        override fun onIsPlayingChanged(isPlaying: Boolean) { if (isPlaying) showInfo(2500) else if (seekable) showInfo(600000) }
        override fun onPlayerError(error: PlaybackException) = handleError(error)
        /** Sound but no picture: this copy is in a video format the Firestick can't show, so use another. */
        override fun onTracksChanged(tracks: androidx.media3.common.Tracks) {
            if (isLive && tracks.containsType(C.TRACK_TYPE_VIDEO) && !tracks.isTypeSupported(C.TRACK_TYPE_VIDEO, true)) tryAltFeed()
        }
    }

    /**
     * A raw MPEG-TS live stream arrives in real time, so the player can only ever be a second or two ahead.
     * If it keeps stalling, switch this session to HLS, which lets the player keep several seconds in hand.
     */
    private fun onRebuffer() {
        val now = System.currentTimeMillis()
        // A 4K copy that keeps stopping is more than this connection can carry: drop to the HD copy of the same channel.
        if (now - uhdStallAt > 120_000L) { uhdStallAt = now; uhdStalls = 0 }
        if (isLive && current().optBoolean("uhd") && ++uhdStalls >= 3) {
            uhdStalls = 0
            if (tryAltFeed(hdOnly = true)) return
        }
        if (now - firstRebufferAt > 120_000L) { firstRebufferAt = now; rebuffers = 0 }
        rebuffers++
        if (isLive && liveFormat == "ts" && !usingFallback && !autoSwitchedToHls && rebuffers >= 2) {
            autoSwitchedToHls = true; liveFormat = "m3u8"; rebuffers = 0
            setStatus("Switching to a steadier stream…", true)
            playCurrent(0.0, false)
        }
    }

    /** Moves to the next backup server address (if any are saved) and carries on from the same point. */
    private fun tryNextServer(): Boolean {
        val c = creds ?: return false
        val total = Servers.all(this, CredStore.load(this) ?: c).size
        if (total < 2 || serversTried >= total - 1) return false
        val next = Servers.next(this, c, c.server) ?: return false
        serversTried++; retries = 0
        creds = c.copy(server = next)
        Servers.setActive(this, next)
        setStatus("Trying backup server ${serversTried}…", true)
        playCurrent(if (seekable) player.currentPosition / 1000.0 else 0.0, usingFallback)
        return true
    }

    /**
     * Asks the provider how many connections the login is using. If another device has them, say so plainly:
     * that's the most common cause of refused or stuttering streams that no setting can fix.
     */
    private fun checkConnectionLimit(refused: Boolean) {
        if (limitChecked) return
        limitChecked = true
        val c = creds ?: return
        io.execute {
            val (active, max) = Xtream.connections(c)
            if (active == null || max == null || max <= 0) return@execute
            // While we're streaming, one of the active connections is ours.
            val others = if (refused) active else active - 1
            if (others >= max || (refused && active >= max)) {
                ui.post {
                    setStatus("Your login is in use on another device ($active of $max connection${if (max == 1) "" else "s"}).\n" +
                        "Stop watching there, or ask your provider for more connections.\n\nOK  try again     BACK  exit", false)
                }
            }
        }
    }

    private fun handleError(e: PlaybackException) {
        val code = e.errorCode
        val network = code in PlaybackException.ERROR_CODE_IO_UNSPECIFIED..PlaybackException.ERROR_CODE_IO_READ_POSITION_OUT_OF_RANGE
        val format = code in PlaybackException.ERROR_CODE_PARSING_CONTAINER_MALFORMED..PlaybackException.ERROR_CODE_DECODING_FORMAT_UNSUPPORTED
        if (code == PlaybackException.ERROR_CODE_BEHIND_LIVE_WINDOW) { player.seekToDefaultPosition(); player.prepare(); return }
        // Live/catch-up: try the other stream format once (.ts ↔ .m3u8).
        // If the automatic switch to HLS doesn't work for this provider, go back to MPEG-TS for good.
        if (autoSwitchedToHls && liveFormat == "m3u8" && (format || code == PlaybackException.ERROR_CODE_IO_BAD_HTTP_STATUS)) {
            liveFormat = "ts"; playCurrent(0.0, false); return
        }
        if ((isLive || kind == "catchup") && !usingFallback && (format || code == PlaybackException.ERROR_CODE_IO_BAD_HTTP_STATUS)) {
            playCurrent(0.0, true); return
        }
        if (code == PlaybackException.ERROR_CODE_IO_BAD_HTTP_STATUS) {
            if (tryNextServer()) return
            if (tryAltFeed()) return
            setStatus("The provider refused this stream.\n\nOK  try again     BACK  exit", false)
            checkConnectionLimit(true); return
        }
        if (network && retries >= 2 && tryNextServer()) return
        if (network && retries < 5) {
            retries++
            val pos = if (seekable) player.currentPosition / 1000.0 else 0.0
            setStatus("Reconnecting… (attempt $retries)", true)
            ui.postDelayed({ playCurrent(pos, usingFallback) }, minOf(8000L, 1000L shl retries))
            return
        }
        if (tryAltFeed()) return
        setStatus(if (format) "This stream's format isn't supported on this device.\n\nBACK  exit" else "The stream couldn't be played.\n\nOK  try again     BACK  exit", false)
    }

    /**
     * The same channel often comes in several feeds (HD, SD, 4K, other packages). When one won't play,
     * remember it as broken and switch to the next copy of the same channel.
     */
    private fun tryAltFeed(hdOnly: Boolean = false): Boolean {
        if (!isLive) return false
        val cur = current()
        val alts = cur.optJSONArray("alts") ?: return false
        if (alts.length() == 0) return false
        var pick = 0
        if (hdOnly) { while (pick < alts.length() && alts.optJSONObject(pick)?.optBoolean("uhd") == true) pick++; if (pick == alts.length()) return false }
        deadIds.add(cur.optString("id")); okIds.remove(cur.optString("id"))
        val next = alts.optJSONObject(pick) ?: return false
        val rest = JSONArray(); for (i in 0 until alts.length()) if (i != pick) rest.put(alts.get(i))
        next.put("alts", rest)
        if (!next.has("title")) next.put("title", cur.optString("title"))
        if (!next.has("subtitle")) next.put("subtitle", cur.optString("subtitle"))
        items.put(index, next)
        retries = 0; autoSwitchedToHls = false; liveFormat = intent.getStringExtra("payload")?.let { JSONObject(it).optString("format", "ts") } ?: "ts"
        setStatus(if (hdOnly) "4K is stopping too often on this connection. Switching to HD…" else "That feed isn't working — trying another copy of this channel…", true)
        playCurrent(0.0, false)
        return true
    }

    /** Near the end of an episode (the credits), offer to skip straight to the next one. */
    private fun checkCredits(d: Long, pos: Long) {
        if (kind != "episode" || index + 1 >= items.length() || d <= 0 || countdown >= 0 || skipDismissed) return
        val creditsZone = maxOf(120_000L, d / 20)  // last 2 minutes, or the last 5% of long episodes
        val inZone = d - pos <= creditsZone && pos > 60_000L
        if (inZone && !skipShown) {
            skipShown = true
            val n = items.optJSONObject(index + 1) ?: return
            nextCard.text = "Skip credits?\nNext: ${n.optString("subtitle")}  ·  ${n.optString("title")}\n\nOK  next episode     BACK  keep watching"
            nextCard.visibility = View.VISIBLE
        } else if (!inZone && skipShown) { skipShown = false; nextCard.visibility = View.GONE }
    }

    private fun onEnded() {
        if (isLive) { retries++; playCurrent(0.0, usingFallback); return }
        record(completed = true)
        if (kind == "episode" && autoplayNext && index + 1 < items.length()) startCountdown()
        else setStatus("Finished\n\nOK  watch again     BACK  exit", false)
    }

    private val tick = object : Runnable {
        override fun run() {
            if (countdown < 0) return
            if (countdown == 0) { nextEpisode(); return }
            val n = items.optJSONObject(index + 1) ?: return
            nextCard.text = "Next episode in ${countdown}s\n${n.optString("subtitle")}  ·  ${n.optString("title")}\n\nOK  play now     BACK  cancel"
            nextCard.visibility = View.VISIBLE
            countdown--
            ui.postDelayed(this, 1000)
        }
    }
    private fun startCountdown() { countdown = countdownSecs; ui.post(tick) }
    private fun cancelCountdown() { countdown = -1; ui.removeCallbacks(tick); nextCard.visibility = View.GONE; setStatus("Finished\n\nOK  watch again     BACK  exit", false) }
    private fun nextEpisode() {
        if (index + 1 >= items.length()) return
        record(); index++; retries = 0
        playCurrent(items.optJSONObject(index)?.optDouble("startAt", 0.0) ?: 0.0)
    }

    private fun zap(delta: Int) {
        if (items.length() < 2) { showInfo(); return }
        index = (index + delta + items.length()) % items.length()
        retries = 0
        playCurrent()
    }

    private fun record(completed: Boolean = false) {
        if (kind != "movie" && kind != "episode") return
        val it = current()
        val d = player.duration; val pos = player.currentPosition
        if (d <= 0 || pos <= 0) return
        results[it.optString("id")] = JSONObject().put("kind", kind).put("id", it.optString("id"))
            .put("position", (if (completed) d else pos) / 1000.0).put("duration", d / 1000.0)
    }

    // ───────── Remote control ─────────

    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        if (event.action != KeyEvent.ACTION_DOWN) return super.dispatchKeyEvent(event)
        when (event.keyCode) {
            KeyEvent.KEYCODE_BACK -> {
                if (countdown >= 0) { cancelCountdown(); return true }
                if (skipShown) { skipShown = false; skipDismissed = true; nextCard.visibility = View.GONE; return true }
                finishWithResult(); return true
            }
            KeyEvent.KEYCODE_DPAD_UP, KeyEvent.KEYCODE_CHANNEL_UP -> { if (isLive) zap(-1) else showInfo(); return true }
            KeyEvent.KEYCODE_DPAD_DOWN, KeyEvent.KEYCODE_CHANNEL_DOWN -> { if (isLive) zap(1) else showInfo(); return true }
            KeyEvent.KEYCODE_DPAD_LEFT, KeyEvent.KEYCODE_MEDIA_REWIND -> {
                if (seekable) { player.seekTo(maxOf(0L, player.currentPosition - (if (event.repeatCount > 3) 30000 else 10000))); showInfo() } else showInfo()
                return true
            }
            KeyEvent.KEYCODE_DPAD_RIGHT, KeyEvent.KEYCODE_MEDIA_FAST_FORWARD -> {
                if (seekable) { player.seekTo(player.currentPosition + (if (event.repeatCount > 3) 60000 else 30000)); showInfo() } else showInfo()
                return true
            }
            KeyEvent.KEYCODE_DPAD_CENTER, KeyEvent.KEYCODE_ENTER, KeyEvent.KEYCODE_NUMPAD_ENTER, KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE -> {
                when {
                    countdown >= 0 -> { ui.removeCallbacks(tick); countdown = -1; nextEpisode() }
                    skipShown -> { skipShown = false; record(completed = true); nextEpisode() }
                    status.visibility == View.VISIBLE && !player.isPlaying && player.playbackState != Player.STATE_BUFFERING -> {
                        retries = 0
                        if (player.playbackState == Player.STATE_ENDED) { player.seekTo(0); player.play(); setStatus(null, false) }
                        else playCurrent(if (seekable) player.currentPosition / 1000.0 else 0.0, usingFallback)
                    }
                    seekable -> { if (player.isPlaying) player.pause() else player.play(); showInfo() }
                    else -> showInfo()
                }
                return true
            }
            KeyEvent.KEYCODE_MENU -> { showOptions(); return true }
        }
        return super.dispatchKeyEvent(event)
    }

    private fun showOptions() {
        val audio = mutableListOf<Pair<String, Tracks.Group?>>()
        val subs = mutableListOf<Pair<String, Tracks.Group?>>(Pair("Subtitles off", null))
        for (g in player.currentTracks.groups) {
            if (!g.isSupported) continue
            val f = g.getTrackFormat(0)
            val label = listOfNotNull(f.label, f.language?.let { Locale(it).displayLanguage }).firstOrNull()?.takeIf { it.isNotBlank() } ?: "Track ${audio.size + 1}"
            when (g.type) {
                C.TRACK_TYPE_AUDIO -> audio.add(Pair("Audio: $label" + (if (g.isSelected) "  ✓" else ""), g))
                C.TRACK_TYPE_TEXT -> subs.add(Pair("Subtitles: $label" + (if (g.isSelected) "  ✓" else ""), g))
            }
        }
        val aspects = listOf("Picture: Fit", "Picture: Fill screen", "Picture: Stretch")
        val hasNext = kind == "episode" && index + 1 < items.length()
        val extra = if (hasNext) listOf("▶  Skip to next episode") else emptyList()
        val labels = extra + audio.map { it.first } + subs.map { it.first } + aspects
        AlertDialog.Builder(this, android.R.style.Theme_Material_Dialog_Alert)
            .setTitle("Options")
            .setItems(labels.toTypedArray()) { _, picked ->
                if (hasNext && picked == 0) { record(completed = true); nextEpisode(); return@setItems }
                val which = picked - extra.size
                val params = player.trackSelectionParameters.buildUpon()
                when {
                    which < audio.size -> audio[which].second?.let { params.setOverrideForType(TrackSelectionOverride(it.mediaTrackGroup, 0)) }
                    which < audio.size + subs.size -> {
                        val g = subs[which - audio.size].second
                        if (g == null) params.setTrackTypeDisabled(C.TRACK_TYPE_TEXT, true)
                        else params.setTrackTypeDisabled(C.TRACK_TYPE_TEXT, false).setOverrideForType(TrackSelectionOverride(g.mediaTrackGroup, 0))
                    }
                    else -> {
                        aspectMode = which - audio.size - subs.size
                        view.resizeMode = when (aspectMode) { 1 -> AspectRatioFrameLayout.RESIZE_MODE_ZOOM; 2 -> AspectRatioFrameLayout.RESIZE_MODE_FILL; else -> AspectRatioFrameLayout.RESIZE_MODE_FIT }
                        return@setItems
                    }
                }
                player.trackSelectionParameters = params.build()
            }
            .show()
    }

    private fun finishWithResult() {
        record()
        val arr = JSONArray()
        results.values.forEach { arr.put(it) }
        val out = JSONObject().put("records", arr).put("kind", kind)
        if (isLive) { out.put("lastChannel", current()); out.put("deadIds", JSONArray(deadIds.toList())); out.put("okIds", JSONArray(okIds.toList())) }
        setResult(RESULT_OK, Intent().putExtra("result", out.toString()))
        finish()
    }

    override fun onStart() { super.onStart(); playing = true }
    override fun onStop() { super.onStop(); playing = false; if (!isFinishing) player.pause() }
    override fun onDestroy() {
        playing = false
        releaseNetwork()
        ui.removeCallbacksAndMessages(null)
        io.shutdownNow()
        player.release()
        super.onDestroy()
    }
}
