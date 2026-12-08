package com.iptvplayer.tv

import android.content.Context
import android.os.Build
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException
import java.net.HttpURLConnection
import java.net.SocketTimeoutException
import java.net.URL
import java.net.URLEncoder
import java.net.UnknownHostException
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec
import javax.net.ssl.SSLException

const val USER_AGENT = "IPTVPlayer/1.0 (Linux; Android; FireTV)"

data class Creds(val server: String, val username: String, val password: String)

/** Stores the connection in private app storage, encrypted with an Android Keystore key where supported. */
object CredStore {
    private const val PREFS = "connection"
    private const val ALIAS = "iptv_connection_key"

    private fun key(): SecretKey? {
        if (Build.VERSION.SDK_INT < 23) return null
        return try {
            val ks = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
            (ks.getEntry(ALIAS, null) as? KeyStore.SecretKeyEntry)?.secretKey ?: run {
                val gen = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
                gen.init(
                    KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                        .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                        .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                        .build()
                )
                gen.generateKey()
            }
        } catch (e: Exception) { null }
    }

    fun save(ctx: Context, c: Creds) {
        val json = JSONObject().put("server", c.server).put("username", c.username).put("password", c.password).toString()
        val k = key()
        val stored = if (k != null) {
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            cipher.init(Cipher.ENCRYPT_MODE, k)
            "1:" + Base64.encodeToString(cipher.iv, Base64.NO_WRAP) + ":" + Base64.encodeToString(cipher.doFinal(json.toByteArray()), Base64.NO_WRAP)
        } else "0:" + Base64.encodeToString(json.toByteArray(), Base64.NO_WRAP)
        ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString("c", stored).apply()
    }

    fun load(ctx: Context): Creds? {
        val s = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString("c", null) ?: return null
        return try {
            val parts = s.split(":")
            val json = if (parts[0] == "1") {
                val k = key() ?: return null
                val cipher = Cipher.getInstance("AES/GCM/NoPadding")
                cipher.init(Cipher.DECRYPT_MODE, k, GCMParameterSpec(128, Base64.decode(parts[1], Base64.NO_WRAP)))
                String(cipher.doFinal(Base64.decode(parts[2], Base64.NO_WRAP)))
            } else String(Base64.decode(parts[1], Base64.NO_WRAP))
            val o = JSONObject(json)
            Creds(o.getString("server"), o.getString("username"), o.getString("password"))
        } catch (e: Exception) { null }
    }

    fun clear(ctx: Context) {
        ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().clear().apply()
    }
}

class XtreamException(val code: String, message: String, val hint: String = "") : Exception(message) {
    fun toJson(): JSONObject = JSONObject().put("code", code).put("message", message).put("hint", hint)
}

object Xtream {
    private fun enc(s: String) = URLEncoder.encode(s, "UTF-8").replace("+", "%20")
    private fun base(c: Creds) = c.server.trimEnd('/')

    fun apiUrl(c: Creds, action: String?, params: Map<String, String> = emptyMap()): String {
        val sb = StringBuilder("${base(c)}/player_api.php?username=${enc(c.username)}&password=${enc(c.password)}")
        if (action != null) sb.append("&action=").append(enc(action))
        for ((k, v) in params) sb.append('&').append(enc(k)).append('=').append(enc(v))
        return sb.toString()
    }

    fun liveUrl(c: Creds, id: Long, format: String) = "${base(c)}/live/${enc(c.username)}/${enc(c.password)}/$id.${if (format == "m3u8") "m3u8" else "ts"}"
    fun movieUrl(c: Creds, id: Long, ext: String?) = "${base(c)}/movie/${enc(c.username)}/${enc(c.password)}/$id.${ext?.takeIf { it.isNotBlank() } ?: "mp4"}"
    fun episodeUrl(c: Creds, id: String, ext: String?) = "${base(c)}/series/${enc(c.username)}/${enc(c.password)}/${enc(id)}.${ext?.takeIf { it.isNotBlank() } ?: "mp4"}"
    fun xmltvUrl(c: Creds) = "${base(c)}/xmltv.php?username=${enc(c.username)}&password=${enc(c.password)}"

    /** /timeshift/{u}/{p}/{minutes}/{YYYY-MM-DD:HH-MM}/{id}.{ext} with the start in the server's time zone. */
    fun catchupUrl(c: Creds, id: Long, startMs: Long, endMs: Long, tz: String?, format: String): String {
        val f = java.text.SimpleDateFormat("yyyy-MM-dd:HH-mm", java.util.Locale.US)
        f.timeZone = java.util.TimeZone.getTimeZone(tz ?: "UTC")
        val minutes = maxOf(1L, Math.ceil((endMs - startMs) / 60000.0).toLong())
        return "${base(c)}/timeshift/${enc(c.username)}/${enc(c.password)}/$minutes/${f.format(java.util.Date(startMs))}/$id.${if (format == "m3u8") "m3u8" else "ts"}"
    }

    fun open(url: String, connectTimeout: Int = 15000, readTimeout: Int = 60000): HttpURLConnection {
        var u = URL(url)
        var redirects = 0
        while (true) {
            val conn = u.openConnection() as HttpURLConnection
            conn.connectTimeout = connectTimeout
            conn.readTimeout = readTimeout
            conn.instanceFollowRedirects = false
            conn.setRequestProperty("User-Agent", USER_AGENT)
            conn.setRequestProperty("Accept", "application/json,*/*")
            val code = conn.responseCode
            if (code in 300..399 && redirects < 5) {
                val loc = conn.getHeaderField("Location") ?: return conn
                conn.disconnect()
                u = URL(u, loc) // allows http <-> https redirects, which HttpURLConnection refuses by default
                redirects++
                continue
            }
            return conn
        }
    }

    fun mapError(e: Throwable): XtreamException = when (e) {
        is XtreamException -> e
        is SocketTimeoutException -> XtreamException("timeout", "The server took too long to respond.", "The server may be busy. Try again in a moment.")
        is UnknownHostException -> XtreamException("unreachable", "The server couldn't be found.", "Check the server address and your internet connection.")
        is SSLException -> XtreamException("secureConnectionFailed", "A secure connection couldn't be made.", "Try the http:// version of the address.")
        is IOException -> XtreamException("unreachable", "The server couldn't be reached.", "Check your internet connection and the server address.")
        else -> XtreamException("unreachable", e.message ?: "Network error")
    }

    /** Candidate base URLs for user input, most secure first. */
    fun candidates(raw: String): List<String> {
        var s = raw.trim()
        if (s.isEmpty() || s.contains(' ')) return emptyList()
        val hadScheme = s.startsWith("http://", true) || s.startsWith("https://", true)
        if (!hadScheme) s = "https://$s"
        return try {
            val u = URL(s)
            if (u.host.isNullOrEmpty()) return emptyList()
            var path = u.path.replace(Regex("/(player_api|get|xmltv|panel_api)\\.php$", RegexOption.IGNORE_CASE), "").trimEnd('/')
            val port = if (u.port > 0) ":${u.port}" else ""
            val primary = "${u.protocol.lowercase()}://${u.host}$port$path"
            if (hadScheme) listOf(primary) else listOf(primary, "http://${u.host}$port$path")
        } catch (e: Exception) { emptyList() }
    }

    /** Validates the details against the server. Returns the account JSON for the UI. */
    fun connect(server: String, username: String, password: String): Pair<Creds, JSONObject> {
        val user = username.trim(); val pass = password.trim()
        if (user.isEmpty() || pass.isEmpty()) throw XtreamException("invalidCredentials", "Enter your username and password.")
        val cands = candidates(server)
        if (cands.isEmpty()) throw XtreamException("invalidServerURL", "That server address doesn't look right.", "Enter the full address from your provider, e.g. http://example.com:8080")
        var last: XtreamException? = null
        for (base in cands) {
            val c = Creds(base, user, pass)
            try {
                val conn = open(apiUrl(c, null), 15000, 20000)
                val code = conn.responseCode
                if (code == 401 || code == 403) throw XtreamException("invalidCredentials", "The username or password was not accepted.", "Check them with your provider — they're case-sensitive.")
                if (code !in 200..299) throw XtreamException("httpStatus", "The server returned an error (HTTP $code).", if (code == 404) "This doesn't look like an Xtream Codes server." else "Try again later.")
                val body = conn.inputStream.bufferedReader().use { it.readText() }.trim()
                val root = try { JSONObject(body) } catch (e: Exception) {
                    throw XtreamException("unsupportedResponse", if (body.startsWith("<")) "The address responded with a web page, not Xtream Codes data." else "The server's response wasn't understood.", "Check the server address.")
                }
                val ui = root.optJSONObject("user_info") ?: throw XtreamException("invalidCredentials", "The username or password was not accepted.", "Check them with your provider — they're case-sensitive.")
                if (ui.optString("auth") != "1" && ui.optInt("auth", 0) != 1) throw XtreamException("invalidCredentials", "The username or password was not accepted.", "Check them with your provider — they're case-sensitive.")
                val status = ui.optString("status", "Active")
                if (!status.equals("active", true) && status.isNotEmpty()) throw XtreamException("accountInactive", "This account is ${status.lowercase()}.", "Contact your provider to renew it.")
                val si = root.optJSONObject("server_info") ?: JSONObject()
                val exp = ui.optString("exp_date").toLongOrNull()
                val account = JSONObject()
                    .put("auth", true).put("status", status)
                    .put("expiresAt", if (exp != null && exp > 946684800L) exp * 1000 else JSONObject.NULL)
                    .put("maxConnections", ui.optString("max_connections").toIntOrNull() ?: JSONObject.NULL)
                    .put("activeConnections", ui.optString("active_cons").toIntOrNull() ?: JSONObject.NULL)
                    .put("allowedFormats", ui.optJSONArray("allowed_output_formats") ?: JSONArray())
                    .put("serverTimezone", si.optString("timezone", ""))
                return c to account
            } catch (e: Throwable) {
                val x = mapError(e)
                last = x
                if (x.code != "unreachable" && x.code != "timeout" && x.code != "secureConnectionFailed") throw x
            }
        }
        throw last ?: XtreamException("unreachable", "The server couldn't be reached.")
    }

    /** (connections in use, connections allowed) from a quick account check, or nulls if unknown. */
    fun connections(c: Creds): Pair<Int?, Int?> = try {
        val conn = open(apiUrl(c, null), 6000, 8000)
        val ui = JSONObject(conn.inputStream.bufferedReader().use { it.readText() }).optJSONObject("user_info") ?: JSONObject()
        Pair(ui.optString("active_cons").toIntOrNull(), ui.optString("max_connections").toIntOrNull())
    } catch (e: Exception) { Pair(null, null) }

    /** Short EPG for the player overlay: [(start, end, title)]. */
    fun shortEpg(c: Creds, streamId: Long, limit: Int = 4): List<Triple<Long, Long, String>> = try {
        val conn = open(apiUrl(c, "get_short_epg", mapOf("stream_id" to streamId.toString(), "limit" to limit.toString())), 8000, 10000)
        val o = JSONObject(conn.inputStream.bufferedReader().use { it.readText() })
        val arr = o.optJSONArray("epg_listings") ?: JSONArray()
        (0 until arr.length()).mapNotNull { i ->
            val e = arr.optJSONObject(i) ?: return@mapNotNull null
            val s = e.optString("start_timestamp").toLongOrNull() ?: return@mapNotNull null
            val t = e.optString("stop_timestamp").toLongOrNull() ?: return@mapNotNull null
            Triple(s * 1000, t * 1000, b64(e.optString("title")))
        }.sortedBy { it.first }
    } catch (e: Exception) { emptyList() }

    fun b64(s: String): String {
        val t = s.trim()
        if (t.length < 4 || t.length % 4 != 0 || !Regex("^[A-Za-z0-9+/]+={0,2}$").matches(t)) return s
        return try {
            val bytes = Base64.decode(t, Base64.DEFAULT)
            val dec = Charsets.UTF_8.newDecoder()
            dec.decode(java.nio.ByteBuffer.wrap(bytes)).toString().ifEmpty { s }
        } catch (e: Exception) { s }
    }
}
