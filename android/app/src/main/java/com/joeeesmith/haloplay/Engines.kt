package com.joeeesmith.haloplay

import android.content.Context
import android.net.Uri
import android.view.View
import androidx.annotation.OptIn
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.TrackSelectionOverride
import androidx.media3.common.Tracks
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.DefaultDataSource
import androidx.media3.datasource.HttpDataSource
import androidx.media3.datasource.okhttp.OkHttpDataSource
import androidx.media3.exoplayer.DefaultLoadControl
import androidx.media3.exoplayer.DefaultRenderersFactory
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.media3.ui.AspectRatioFrameLayout
import androidx.media3.ui.PlayerView
import org.videolan.libvlc.LibVLC
import org.videolan.libvlc.Media
import org.videolan.libvlc.MediaPlayer
import org.videolan.libvlc.util.VLCVideoLayout
import java.util.Locale
import java.util.concurrent.TimeUnit

enum class St { LOADING, PLAYING, PAUSED, ENDED, FAILED }
/** Why playing stopped. HTTP: the server refused it, so the other player won't help. FORMAT: this player can't decode it, the other might. */
enum class Why { HTTP, FORMAT, OTHER }
class Track(val group: String, val label: String, val on: Boolean, val pick: () -> Unit)

/** One way of playing video. Android's own player handles almost everything; VLC takes what the phone can't decode. */
interface Engine {
    val view: View
    var onState: (St, Why, String) -> Unit
    val time: Double
    val duration: Double
    val playing: Boolean
    fun load(url: String, startAt: Double)
    fun play()
    fun pause()
    fun stop()
    fun seek(t: Double)
    fun fill(on: Boolean)
    fun tracks(): List<Track>
}

private fun langName(code: String?): String? = code?.takeIf { it.isNotBlank() && it != "und" }?.let { Locale(it).getDisplayLanguage(Locale.ENGLISH) }

@OptIn(UnstableApi::class)
class ExoEngine(ctx: Context, buffer: String, live: Boolean, private val lang: String?) : Engine {
    private val player: ExoPlayer
    override val view = PlayerView(ctx).apply { useController = false; setShutterBackgroundColor(android.graphics.Color.BLACK) }
    override var onState: (St, Why, String) -> Unit = { _, _, _ -> }

    init {
        val client = Net.http.newBuilder().connectTimeout(8, TimeUnit.SECONDS).readTimeout(15, TimeUnit.SECONDS).build()
        val source = DefaultDataSource.Factory(ctx, OkHttpDataSource.Factory(client).setUserAgent(Net.UA))
        val (start, resume) = when (buffer) { "low", "fast" -> 1000 to 2500; "max" -> 4000 to 9000; else -> 2000 to 5000 }
        player = ExoPlayer.Builder(ctx, DefaultRenderersFactory(ctx).setEnableDecoderFallback(true))
            .setMediaSourceFactory(DefaultMediaSourceFactory(source))
            .setLoadControl(DefaultLoadControl.Builder().setBufferDurationsMs(if (live) 15000 else 30000, if (live) 45000 else 75000, start, resume)
                .setTargetBufferBytes(96 * 1024 * 1024).setPrioritizeTimeOverSizeThresholds(true).build())
            .setAudioAttributes(AudioAttributes.Builder().setUsage(C.USAGE_MEDIA).setContentType(C.AUDIO_CONTENT_TYPE_MOVIE).build(), true)
            .setHandleAudioBecomingNoisy(true).setWakeMode(C.WAKE_MODE_NETWORK)
            .build()
        // Films and series often carry several languages, and the first one isn't always English.
        lang?.let { player.trackSelectionParameters = player.trackSelectionParameters.buildUpon().setPreferredAudioLanguages(it).build() }
        view.player = player
        player.addListener(object : Player.Listener {
            override fun onPlaybackStateChanged(s: Int) = tell()
            override fun onPlayWhenReadyChanged(p: Boolean, reason: Int) = tell()
            override fun onPlayerError(e: PlaybackException) {
                val http = generateSequence(e as Throwable?) { it.cause }.any { it is HttpDataSource.InvalidResponseCodeException }
                val format = e.errorCode in 3000..4999 // couldn't read the file, or couldn't decode it
                onState(St.FAILED, if (http) Why.HTTP else if (format) Why.FORMAT else Why.OTHER, if (http) "The provider refused this stream" else "This stream couldn't be played")
            }
            /** Plays, but silently or without a picture: the phone has no decoder for it. Dolby sound on many phones, for example. */
            override fun onTracksChanged(t: Tracks) {
                for (type in listOf(C.TRACK_TYPE_AUDIO, C.TRACK_TYPE_VIDEO)) {
                    val g = t.groups.filter { it.type == type }
                    if (g.isNotEmpty() && g.none { it.isSupported }) { onState(St.FAILED, Why.FORMAT, "This phone can't decode it"); return }
                }
            }
        })
    }
    private fun tell() = when (player.playbackState) {
        Player.STATE_BUFFERING -> onState(St.LOADING, Why.OTHER, "")
        Player.STATE_READY -> onState(if (player.playWhenReady) St.PLAYING else St.PAUSED, Why.OTHER, "")
        Player.STATE_ENDED -> onState(St.ENDED, Why.OTHER, "")
        else -> Unit
    }
    override val time get() = player.currentPosition / 1000.0
    override val duration get() = if (player.duration > 0 && !player.isCurrentMediaItemLive) player.duration / 1000.0 else 0.0
    override val playing get() = player.isPlaying
    override fun load(url: String, startAt: Double) {
        onState(St.LOADING, Why.OTHER, "")
        player.setMediaItem(MediaItem.fromUri(url), if (startAt > 0) (startAt * 1000).toLong() else C.TIME_UNSET)
        player.prepare(); player.play()
    }
    override fun play() = player.play()
    override fun pause() = player.pause()
    override fun stop() { onState = { _, _, _ -> }; view.player = null; player.release() }
    override fun seek(t: Double) = player.seekTo((maxOf(0.0, t) * 1000).toLong())
    override fun fill(on: Boolean) { view.resizeMode = if (on) AspectRatioFrameLayout.RESIZE_MODE_ZOOM else AspectRatioFrameLayout.RESIZE_MODE_FIT }
    override fun tracks(): List<Track> {
        val out = mutableListOf<Track>()
        for ((type, name) in listOf(C.TRACK_TYPE_AUDIO to "Audio", C.TRACK_TYPE_TEXT to "Subtitles")) {
            val groups = player.currentTracks.groups.filter { it.type == type && it.isSupported }
            if (type == C.TRACK_TYPE_AUDIO && groups.size < 2) continue
            if (type == C.TRACK_TYPE_TEXT && groups.isNotEmpty()) out += Track(name, "Off", groups.none { it.isSelected }) {
                player.trackSelectionParameters = player.trackSelectionParameters.buildUpon().setTrackTypeDisabled(type, true).build()
            }
            groups.forEachIndexed { i, g ->
                val f = g.getTrackFormat(0)
                out += Track(name, f.label ?: langName(f.language) ?: "Track ${i + 1}", g.isSelected) {
                    player.trackSelectionParameters = player.trackSelectionParameters.buildUpon().setTrackTypeDisabled(type, false)
                        .setOverrideForType(TrackSelectionOverride(g.mediaTrackGroup, 0)).build()
                }
            }
        }
        return out
    }
}

class VlcEngine(ctx: Context, buffer: String, private val lang: String?) : Engine {
    private val vlc = LibVLC(ctx, arrayListOf("--http-reconnect", "--network-caching=" + when (buffer) { "max" -> 8000; "low", "fast" -> 1500; else -> 3500 }))
    private val mp = MediaPlayer(vlc)
    private val host = VLCVideoLayout(ctx)
    private var langChecked = false
    override val view: View get() = host
    override var onState: (St, Why, String) -> Unit = { _, _, _ -> }

    init {
        mp.attachViews(host, null, true, false)
        mp.setEventListener { e ->
            when (e.type) {
                MediaPlayer.Event.Playing, MediaPlayer.Event.TimeChanged -> if (mp.isPlaying) { preferLanguage(); onState(St.PLAYING, Why.OTHER, "") }
                MediaPlayer.Event.Paused -> onState(St.PAUSED, Why.OTHER, "")
                MediaPlayer.Event.Opening -> onState(St.LOADING, Why.OTHER, "")
                MediaPlayer.Event.Buffering -> if (e.buffering < 100f && !mp.isPlaying) onState(St.LOADING, Why.OTHER, "")
                MediaPlayer.Event.EndReached -> onState(St.ENDED, Why.OTHER, "")
                MediaPlayer.Event.EncounteredError -> onState(St.FAILED, Why.FORMAT, "This stream couldn't be played")
            }
        }
    }
    /** Once the tracks are known, switch to the preferred language if VLC started on another one ("Track 2 - [English]"). */
    private fun preferLanguage() {
        if (langChecked) return
        val name = langName(lang) ?: return; val all = mp.audioTracks ?: return
        if (all.size < 2) return
        langChecked = true
        val hits = all.filter { it.name.contains(name, true) }.map { it.id }
        if (hits.isNotEmpty() && mp.audioTrack !in hits) mp.setAudioTrack(hits.first())
    }
    override val time get() = maxOf(0L, mp.time) / 1000.0
    override val duration get() = maxOf(0L, mp.length) / 1000.0
    override val playing get() = mp.isPlaying
    override fun load(url: String, startAt: Double) {
        langChecked = false
        onState(St.LOADING, Why.OTHER, "")
        val m = Media(vlc, Uri.parse(url))
        m.setHWDecoderEnabled(true, false)
        m.addOption(":http-user-agent=" + Net.UA)
        if (lang != null) m.addOption(":audio-language=$lang,${langName(lang)}")
        if (startAt > 0) m.addOption(":start-time=" + startAt.toInt())
        mp.media = m; m.release()
        mp.play()
    }
    override fun play() { mp.play() }
    override fun pause() = mp.pause()
    override fun stop() { onState = { _, _, _ -> }; mp.setEventListener(null); mp.stop(); mp.detachViews(); mp.release(); vlc.release() }
    override fun seek(t: Double) { mp.time = (maxOf(0.0, t) * 1000).toLong() }
    override fun fill(on: Boolean) { mp.videoScale = if (on) MediaPlayer.ScaleType.SURFACE_FIT_SCREEN else MediaPlayer.ScaleType.SURFACE_BEST_FIT }
    override fun tracks(): List<Track> {
        val out = mutableListOf<Track>()
        mp.audioTracks?.filter { it.id >= 0 }?.takeIf { it.size > 1 }?.forEach { t -> out += Track("Audio", t.name, t.id == mp.audioTrack) { mp.setAudioTrack(t.id) } }
        mp.spuTracks?.takeIf { it.isNotEmpty() }?.forEach { t -> out += Track("Subtitles", if (t.id < 0) "Off" else t.name, t.id == mp.spuTrack) { mp.setSpuTrack(t.id) } }
        return out
    }
}
