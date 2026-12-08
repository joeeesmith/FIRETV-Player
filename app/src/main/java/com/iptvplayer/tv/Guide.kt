package com.iptvplayer.tv

import android.content.Context
import android.util.Xml
import org.json.JSONArray
import org.json.JSONObject
import org.xmlpull.v1.XmlPullParser
import java.io.BufferedInputStream
import java.io.DataInputStream
import java.io.DataOutputStream
import java.io.File
import java.text.Normalizer
import java.util.Calendar
import java.util.TimeZone

/**
 * The provider's full TV guide (XMLTV), parsed as a stream so it never needs the whole 60 MB in memory,
 * kept in compact arrays and cached on disk. Powers the Match Finder. Same rules as the Mac app's core.js.
 */
object Guide {
    private const val MAX_AGE = 6 * 3600 * 1000L
    @Volatile private var data: Data? = null
    private val lock = Object()

    class Data(
        val fetchedAt: Long,
        val channels: Array<String>,
        val start: LongArray, val stop: LongArray, val ch: IntArray,
        val title: Array<String>, val desc: Array<String?>,
    ) {
        val foldedTitle: Array<String> by lazy { Array(title.size) { fold(title[it]) } }
        val size get() = start.size
        /** Channel id → programme indices sorted by start time (built once, used by the TV guide). */
        val byChannel: Map<String, IntArray> by lazy {
            val lists = HashMap<Int, ArrayList<Int>>()
            for (i in 0 until size) lists.getOrPut(ch[i]) { ArrayList() }.add(i)
            val out = HashMap<String, IntArray>(lists.size * 2)
            for ((c, l) in lists) out[channels[c]] = l.sortedBy { start[it] }.toIntArray()
            out
        }
    }

    @Volatile private var loading = false

    /** An empty guide is re-checked every 20 minutes; a full one every 6 hours. */
    private fun maxAge(d: Data) = if (d.size == 0) 20 * 60_000L else MAX_AGE

    /** Guide data if it's already in memory; otherwise starts loading it in the background and returns null. */
    fun peek(ctx: Context, creds: Creds?): Data? {
        val d = data
        if (d != null) {
            if (System.currentTimeMillis() - d.fetchedAt > maxAge(d)) prewarm(ctx, creds)
            return d
        }
        prewarm(ctx, creds)
        return null
    }

    fun prewarm(ctx: Context, creds: Creds?) {
        if (creds == null || loading) return
        loading = true
        Thread {
            try {
                // Don't compete with a stream that's playing: wait until it stops.
                while (PlayerActivity.playing) Thread.sleep(5000)
                get(ctx, creds, false); data?.byChannel
            } catch (e: Exception) { } finally { loading = false }
        }.apply { priority = Thread.MIN_PRIORITY + 1 }.start()
    }

    /** Programmes for several channels between [from, to]: { epgId: [[start, stop, title], …] }. */
    fun schedules(d: Data, ids: List<String>, from: Long, to: Long, perChannel: Int): JSONObject {
        val out = JSONObject()
        val idx = d.byChannel
        for (raw in ids) {
            val id = raw.lowercase()
            val list = idx[id] ?: continue
            val arr = JSONArray()
            for (i in list) {
                if (d.stop[i] <= from) continue
                if (d.start[i] > to || arr.length() >= perChannel) break
                arr.put(JSONArray().put(d.start[i]).put(d.stop[i]).put(d.title[i]))
            }
            out.put(id, arr)
        }
        return out
    }

    fun fold(s: String): String =
        Normalizer.normalize(s, Normalizer.Form.NFKD).replace(Regex("\\p{Mn}+"), "").lowercase()

    private fun file(ctx: Context) = File(ctx.filesDir, "guide.bin")

    fun status(): JSONObject? = data?.let { JSONObject().put("fetchedAt", it.fetchedAt).put("programmes", it.size) }

    fun clear(ctx: Context) { synchronized(lock) { data = null; file(ctx).delete() } }

    /** Returns guide data, loading from disk or downloading as needed. */
    fun get(ctx: Context, creds: Creds, force: Boolean): Data = synchronized(lock) {
        val now = System.currentTimeMillis()
        data?.let { if (!force && now - it.fetchedAt < maxAge(it)) return it }
        if (!force && data == null) {
            readDisk(ctx)?.let { data = it; if (now - it.fetchedAt < maxAge(it)) return it }
        }
        try {
            val fresh = download(creds)
            data = fresh
            writeDisk(ctx, fresh)
            fresh
        } catch (e: Exception) {
            data ?: throw Xtream.mapError(e)
        }
    }

    private val MATCH_RE = Regex("\\s(vs?\\.?|v\\.?|x|-|–|—|@)\\s", RegexOption.IGNORE_CASE)

    private fun xmltvTime(v: String?): Long? {
        if (v == null) return null
        val m = Regex("^(\\d{4})(\\d{2})(\\d{2})(\\d{2})(\\d{2})(\\d{2})?\\s*([+-]\\d{4})?").find(v) ?: return null
        val g = m.groupValues
        val cal = Calendar.getInstance(TimeZone.getTimeZone("UTC"))
        cal.clear()
        cal.set(g[1].toInt(), g[2].toInt() - 1, g[3].toInt(), g[4].toInt(), g[5].toInt(), g[6].ifEmpty { "0" }.toInt())
        var t = cal.timeInMillis
        if (g[7].isNotEmpty()) {
            val sign = if (g[7][0] == '-') -1 else 1
            t -= sign * (g[7].substring(1, 3).toInt() * 60 + g[7].substring(3, 5).toInt()) * 60000L
        }
        return t
    }

    private fun download(creds: Creds): Data {
        val conn = Xtream.open(Xtream.xmltvUrl(creds), 20000, 120000)
        if (conn.responseCode !in 200..299) throw XtreamException("httpStatus", "The TV guide couldn't be downloaded (HTTP ${conn.responseCode}).")
        val now = System.currentTimeMillis()
        val from = now - 7 * 86400_000L
        val to = now + 8 * 86400_000L
        val chIndex = HashMap<String, Int>()
        val channels = ArrayList<String>()
        val intern = HashMap<String, String>()
        var n = 0
        var start = LongArray(65536); var stop = LongArray(65536); var ch = IntArray(65536)
        val titles = ArrayList<String>(65536); val descs = ArrayList<String?>(65536)

        val parser = Xml.newPullParser()
        parser.setFeature(XmlPullParser.FEATURE_PROCESS_NAMESPACES, false)
        BufferedInputStream(PoliteStream(conn.inputStream), 1 shl 16).use { input ->
            parser.setInput(input, null)
            var inProg = false; var keep = false
            var pStart = 0L; var pStop = 0L; var pCh = ""
            var title: String? = null; var desc: String? = null
            var ev = parser.eventType
            while (ev != XmlPullParser.END_DOCUMENT) {
                when (ev) {
                    XmlPullParser.START_TAG -> when (parser.name) {
                        "programme" -> {
                            pStart = xmltvTime(parser.getAttributeValue(null, "start")) ?: 0
                            pStop = xmltvTime(parser.getAttributeValue(null, "stop")) ?: 0
                            pCh = (parser.getAttributeValue(null, "channel") ?: "").lowercase()
                            keep = pStart > 0 && pStop > from && pStart < to && pCh.isNotEmpty()
                            inProg = true; title = null; desc = null
                        }
                        "title" -> if (inProg && keep && title == null) title = parser.nextText()
                        "desc" -> if (inProg && keep && desc == null) desc = parser.nextText()
                    }
                    XmlPullParser.END_TAG -> if (parser.name == "programme" && inProg) {
                        inProg = false
                        val t = title?.trim()
                        if (keep && !t.isNullOrEmpty()) {
                            if (n == start.size) {
                                start = start.copyOf(n * 2); stop = stop.copyOf(n * 2); ch = ch.copyOf(n * 2)
                            }
                            val ci = chIndex.getOrPut(pCh) { channels.add(pCh); channels.size - 1 }
                            start[n] = pStart; stop[n] = pStop; ch[n] = ci
                            titles.add(intern.getOrPut(t) { t })
                            // Keep descriptions only when they name a fixture, to keep memory low on Fire TV.
                            val d = desc?.trim()?.take(200)
                            descs.add(if (d != null && MATCH_RE.containsMatchIn(d)) d else null)
                            n++
                        }
                    }
                }
                ev = parser.next()
            }
        }
        conn.disconnect()
        // Providers sometimes publish a guide with channels but no programmes; keep that as an (empty) result.
        return Data(now, channels.toTypedArray(), start.copyOf(n), stop.copyOf(n), ch.copyOf(n), titles.toTypedArray(), descs.toTypedArray())
    }

    private fun writeDisk(ctx: Context, d: Data) {
        try {
            val tmp = File(ctx.filesDir, "guide.tmp")
            DataOutputStream(tmp.outputStream().buffered(1 shl 16)).use { o ->
                o.writeInt(2); o.writeLong(d.fetchedAt)
                o.writeInt(d.channels.size); d.channels.forEach { o.writeUTF(it) }
                o.writeInt(d.size)
                for (i in 0 until d.size) {
                    o.writeLong(d.start[i]); o.writeLong(d.stop[i]); o.writeInt(d.ch[i])
                    o.writeUTF(d.title[i].take(20000)); o.writeUTF(d.desc[i] ?: "")
                }
            }
            tmp.renameTo(file(ctx))
        } catch (e: Exception) { }
    }

    private fun readDisk(ctx: Context): Data? {
        val f = file(ctx)
        if (!f.exists()) return null
        return try {
            DataInputStream(f.inputStream().buffered(1 shl 16)).use { i ->
                if (i.readInt() != 2) return null
                val fetched = i.readLong()
                val channels = Array(i.readInt()) { i.readUTF() }
                val n = i.readInt()
                val s = LongArray(n); val e = LongArray(n); val c = IntArray(n)
                val intern = HashMap<String, String>()
                val t = arrayOfNulls<String>(n); val d = arrayOfNulls<String>(n)
                for (k in 0 until n) {
                    s[k] = i.readLong(); e[k] = i.readLong(); c[k] = i.readInt()
                    val tt = i.readUTF(); t[k] = intern.getOrPut(tt) { tt }
                    d[k] = i.readUTF().ifEmpty { null }
                }
                @Suppress("UNCHECKED_CAST")
                Data(fetched, channels, s, e, c, t as Array<String>, d)
            }
        } catch (e: Exception) { null }
    }

    // ── Search (mirrors core.js searchGuide) ──

    private val ALIASES = listOf(
        listOf("barcelona", "barca", "fc barcelona"), listOf("real madrid", "r madrid", "real m"),
        listOf("atletico madrid", "atletico de madrid", "atleti", "atl madrid", "at madrid"),
        listOf("manchester united", "man utd", "man united", "man u"), listOf("manchester city", "man city"),
        listOf("tottenham", "spurs", "tottenham hotspur"), listOf("wolverhampton", "wolves"), listOf("newcastle", "newcastle united"),
        listOf("west ham", "west ham united"), listOf("nottingham forest", "nott'm forest", "forest"),
        listOf("brighton", "brighton & hove albion", "brighton and hove albion"), listOf("psg", "paris saint-germain", "paris sg", "paris saint germain"),
        listOf("bayern", "bayern munich", "bayern munchen", "fc bayern"), listOf("inter", "inter milan", "internazionale"), listOf("ac milan", "milan"),
        listOf("juventus", "juve"), listOf("borussia dortmund", "dortmund", "bvb"), listOf("celtic", "celtic fc"), listOf("rangers", "rangers fc"),
        listOf("sporting", "sporting cp", "sporting lisbon"), listOf("benfica", "sl benfica"), listOf("porto", "fc porto"), listOf("ajax", "afc ajax"),
        listOf("napoli", "ssc napoli"), listOf("leverkusen", "bayer leverkusen"), listOf("southampton", "saints", "southampton fc"),
    )

    private fun expand(q: String): List<String> {
        val f = fold(q).trim().replace(Regex("\\s+"), " ")
        if (f.isEmpty()) return emptyList()
        val set = linkedSetOf(f)
        for (g in ALIASES) if (f in g) set.addAll(g)
        return set.toList()
    }

    private fun wordHit(text: String, kw: String): Boolean {
        var from = 0
        while (true) {
            val i = text.indexOf(kw, from)
            if (i < 0) return false
            val before = i == 0 || !text[i - 1].isLetterOrDigit()
            val a = i + kw.length
            val after = a >= text.length || !text[a].isLetterOrDigit()
            if (before && after) return true
            from = i + 1
        }
    }

    private fun canonical(name: String): String {
        var f = fold(name).replace(Regex("^(live|en directo|en vivo|direct)\\s*[:-]?\\s*"), "")
            .replace(Regex("[^a-z0-9 ]+"), " ").replace(Regex("\\b(fc|cf|afc|sc|ssc|cd|ud|rcd)\\b"), " ").replace(Regex("\\s+"), " ").trim()
        for (g in ALIASES) if (g.any { it.replace(Regex("[^a-z0-9 ]+"), " ") == f }) return g[0]
        return f
    }

    private fun matchupKey(title: String): String? {
        val m = MATCH_RE.find(title) ?: return null
        val left = title.substring(0, m.range.first).split(':', '|').last()
        val right = title.substring(m.range.last + 1).split(Regex("\\s[-–—|(]\\s?|,|:"))[0]
        val a = canonical(left); val b = canonical(right)
        if (a.isEmpty() || b.isEmpty()) return null
        return listOf(a, b).sorted().joinToString(" v ")
    }

    fun search(d: Data, query: String, from: Long, to: Long, matchesOnly: Boolean, limit: Int): JSONArray {
        val alts = expand(query)
        if (alts.isEmpty()) return JSONArray()
        class G(val title: String, val desc: String?, val start: Long, val stop: Long) { var t = title; val chans = LinkedHashSet<String>() }
        val groups = LinkedHashMap<String, G>()
        val ft = d.foldedTitle
        for (i in 0 until d.size) {
            if (d.stop[i] < from || d.start[i] > to) continue
            var hit = alts.any { ft[i].contains(it) && wordHit(ft[i], it) }
            var inDesc = false
            val desc = d.desc[i]
            if (!hit && desc != null) { val fd = fold(desc); hit = alts.any { wordHit(fd, it) }; inDesc = hit }
            if (!hit) continue
            val title = d.title[i]
            if (matchesOnly && !MATCH_RE.containsMatchIn(title) && !(inDesc && desc != null && MATCH_RE.containsMatchIn(desc))) continue
            val mk = matchupKey(title)
            val key = if (mk != null) "$mk|${Math.round(d.start[i] / 1800000.0)}" else fold(title).replace(Regex("[^a-z0-9]+"), " ").trim() + "|" + Math.round(d.start[i] / 300000.0)
            val g = groups.getOrPut(key) { G(title, desc, d.start[i], d.stop[i]) }
            if (title.length > g.t.length && !title.lowercase().startsWith("live")) g.t = title
            g.chans.add(d.channels[d.ch[i]])
        }
        val out = JSONArray()
        groups.values.sortedBy { it.start }.take(limit).forEach { g ->
            out.put(JSONObject().put("title", g.t).put("desc", g.desc ?: "").put("start", g.start).put("stop", g.stop).put("channels", JSONArray(g.chans.toList())))
        }
        return out
    }
}

/** Pauses a background download while something is playing, so the stream gets all the bandwidth. */
private class PoliteStream(private val inner: java.io.InputStream) : java.io.FilterInputStream(inner) {
    private fun waitWhilePlaying() { var waited = 0; while (PlayerActivity.playing && waited < 600) { Thread.sleep(500); waited++ } }
    override fun read(): Int { waitWhilePlaying(); return inner.read() }
    override fun read(b: ByteArray, off: Int, len: Int): Int { waitWhilePlaying(); return inner.read(b, off, len) }
}
