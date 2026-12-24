package com.joeeesmith.haloplay

import android.webkit.WebResourceResponse
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject
import java.io.ByteArrayInputStream
import java.net.ConnectException
import java.net.SocketTimeoutException
import java.net.UnknownHostException
import java.util.concurrent.TimeUnit
import javax.net.ssl.SSLException

/** Network jobs the page can't do itself. */
object Net {
    const val UA = "HaloPlay/1.0 (Android)"
    val http: OkHttpClient = OkHttpClient.Builder().connectTimeout(12, TimeUnit.SECONDS).readTimeout(60, TimeUnit.SECONDS).build()
    private val quick = http.newBuilder().connectTimeout(6, TimeUnit.SECONDS).readTimeout(8, TimeUnit.SECONDS).build()
    private fun get(url: String) = Request.Builder().url(url).header("User-Agent", UA).build()

    /** Fetches a provider's answer for the page, so providers without browser permissions still work. */
    fun proxy(url: String): WebResourceResponse {
        val h = mutableMapOf("Access-Control-Allow-Origin" to "*", "Cache-Control" to "no-store")
        return try {
            val r = http.newCall(get(url)).execute()
            val type = (r.header("Content-Type") ?: "application/json").substringBefore(';').trim()
            val code = if (r.code in 300..399 || r.code < 200) 502 else r.code // a WebView refuses any other number
            WebResourceResponse(type, "utf-8", code, r.message.ifBlank { "Status" }, h, r.body?.byteStream() ?: ByteArrayInputStream(ByteArray(0)))
        } catch (e: Exception) {
            // The words the shared code looks for, so the message on screen matches the other apps.
            h["X-Failed"] = when (e) { is SocketTimeoutException -> "ETIMEDOUT"; is UnknownHostException -> "ENOTFOUND"; is SSLException -> "SSL"; is ConnectException -> "ECONNREFUSED"; else -> "ECONNRESET" }
            WebResourceResponse("text/plain", "utf-8", 502, "Failed", h, ByteArrayInputStream(ByteArray(0)))
        }
    }

    /** Device sync (Firestore only). */
    fun syncHttp(method: String, url: String, body: String): JSONObject {
        if (!url.startsWith("https://firestore.googleapis.com/")) return JSONObject().put("status", 0).put("error", "Not allowed")
        return try {
            val b = if (method == "GET" || method == "DELETE") null else body.toRequestBody("application/json".toMediaType())
            http.newCall(Request.Builder().url(url).method(method, b).build()).execute().use { JSONObject().put("status", it.code).put("body", it.body?.string() ?: "") }
        } catch (e: Exception) { JSONObject().put("status", 0).put("error", e.message ?: "network error") }
    }

    /** Downloads for about 7 seconds and reports the speed, ignoring the first second while it ramps up. */
    fun speedTest(url: String): JSONObject {
        val t0 = System.nanoTime(); var total = 0L; var markAt = 0L; var markBytes = 0L; var last = t0
        try {
            quick.newCall(get(url)).execute().use { r ->
                if (!r.isSuccessful) return JSONObject().put("error", "The server answered ${r.code}")
                val input = r.body!!.byteStream(); val buf = ByteArray(1 shl 16)
                while (true) {
                    val n = input.read(buf); if (n < 0) break
                    total += n; last = System.nanoTime()
                    if (markAt == 0L && last - t0 > 1_000_000_000L) { markAt = last; markBytes = total }
                    if (last - t0 > 7_000_000_000L || total > 120L * 1024 * 1024) break
                }
            }
        } catch (e: Exception) { if (total == 0L) return JSONObject().put("error", "No data received") }
        val marked = markAt > 0 && last > markAt
        val secs = (last - if (marked) markAt else t0) / 1e9
        return JSONObject().put("mbps", if (secs > 0) (if (marked) total - markBytes else total) * 8 / secs / 1e6 else 0.0)
    }

    /** A copy of a channel works if 48 KB arrives within 6 seconds. */
    fun works(url: String): Boolean = try {
        quick.newCall(get(url)).execute().use { r ->
            val t0 = System.currentTimeMillis(); var got = 0; val buf = ByteArray(16 * 1024); val input = r.body!!.byteStream()
            if (r.isSuccessful) while (got < 48 * 1024 && System.currentTimeMillis() - t0 < 6000) { val n = input.read(buf); if (n < 0) break; got += n }
            got >= 48 * 1024
        }
    } catch (e: Exception) { false }
}
