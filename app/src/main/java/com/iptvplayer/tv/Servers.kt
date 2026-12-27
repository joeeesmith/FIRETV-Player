package com.iptvplayer.tv

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.Callable
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

/**
 * Backup server addresses for the same login. Providers often hand out two or three URLs; when one is slow
 * or down, the app moves to the next one on its own and remembers which one is working.
 *
 * The signed-in address stays the "main" one (in [CredStore]); backups and the one currently in use live here.
 */
object Servers {
    private const val PREFS = "servers"
    const val MAX_BACKUPS = 3

    private fun prefs(ctx: Context) = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
    private fun norm(u: String) = u.trim().trimEnd('/')

    fun backups(ctx: Context): List<String> {
        val a = try { JSONArray(prefs(ctx).getString("backups", "[]")) } catch (e: Exception) { JSONArray() }
        return (0 until a.length()).map { norm(a.optString(it)) }.filter { it.isNotEmpty() }
    }

    private fun saveBackups(ctx: Context, list: List<String>) {
        prefs(ctx).edit().putString("backups", JSONArray(list.distinct().take(MAX_BACKUPS)).toString()).apply()
    }

    /** Main address first, then backups. */
    fun all(ctx: Context, c: Creds): List<String> = (listOf(norm(c.server)) + backups(ctx)).distinct()

    /** The address to use right now: the last one that worked, else the main one. */
    fun active(ctx: Context, c: Creds): String {
        val a = prefs(ctx).getString("active", null)?.let(::norm)
        return if (a != null && a in all(ctx, c)) a else norm(c.server)
    }

    fun setActive(ctx: Context, url: String) { prefs(ctx).edit().putString("active", norm(url)).apply() }

    /** The same login, pointed at the address currently in use. */
    fun creds(ctx: Context): Creds? = CredStore.load(ctx)?.let { it.copy(server = active(ctx, it)) }

    /** The address after [from] in the list (wrapping round), or null if there's only one. */
    fun next(ctx: Context, c: Creds, from: String): String? {
        val list = all(ctx, CredStore.load(ctx) ?: c)
        if (list.size < 2) return null
        val i = list.indexOf(norm(from))
        return list[(i + 1).mod(list.size)]
    }

    /** Checks the address accepts this login, then saves it as a backup. Returns the cleaned-up address. */
    fun add(ctx: Context, url: String): String {
        val main = CredStore.load(ctx) ?: throw XtreamException("invalidCredentials", "Sign in first.")
        if (backups(ctx).size >= MAX_BACKUPS) throw XtreamException("tooMany", "You can save up to $MAX_BACKUPS backup addresses.", "Remove one first.")
        val (checked, _) = Xtream.connect(url, main.username, main.password)
        val u = norm(checked.server)
        if (u == norm(main.server) || u in backups(ctx)) throw XtreamException("duplicate", "That address is already saved.")
        saveBackups(ctx, backups(ctx) + u)
        return u
    }

    fun remove(ctx: Context, url: String) {
        saveBackups(ctx, backups(ctx).filter { it != norm(url) })
        if (prefs(ctx).getString("active", null)?.let(::norm) == norm(url)) prefs(ctx).edit().remove("active").apply()
    }

    /** Back to the main address, keeping the backups. */
    fun useMain(ctx: Context) { prefs(ctx).edit().remove("active").apply() }

    fun clear(ctx: Context) { prefs(ctx).edit().clear().apply() }

    /**
     * Times a quick login check against every address at once and switches to the fastest that works.
     * Returns [{url, ms|null, main, active}] for the Settings screen.
     */
    fun rank(ctx: Context): JSONArray {
        val main = CredStore.load(ctx) ?: return JSONArray()
        val list = all(ctx, main)
        val pool = Executors.newFixedThreadPool(list.size)
        val timings = try {
            list.map { url ->
                pool.submit(Callable {
                    val t0 = System.nanoTime()
                    try {
                        val conn = Xtream.open(Xtream.apiUrl(main.copy(server = url), null), 6000, 8000)
                        val ok = conn.responseCode in 200..299 && conn.inputStream.use { it.readBytes().size } > 0
                        conn.disconnect()
                        if (ok) (System.nanoTime() - t0) / 1_000_000 else null
                    } catch (e: Exception) { null }
                })
            }.map { f -> try { f.get(12, TimeUnit.SECONDS) } catch (e: Exception) { null } }
        } finally { pool.shutdownNow() }
        val best = list.indices.filter { timings[it] != null }.minByOrNull { timings[it]!! }
        if (best != null) setActive(ctx, list[best])
        val act = active(ctx, main)
        val out = JSONArray()
        list.forEachIndexed { i, url ->
            out.put(JSONObject().put("url", url).put("ms", timings[i] ?: JSONObject.NULL).put("main", i == 0).put("active", url == act))
        }
        return out
    }

    fun describe(ctx: Context): JSONArray {
        val main = CredStore.load(ctx) ?: return JSONArray()
        val act = active(ctx, main)
        val out = JSONArray()
        all(ctx, main).forEachIndexed { i, url -> out.put(JSONObject().put("url", url).put("main", i == 0).put("active", url == act)) }
        return out
    }
}
