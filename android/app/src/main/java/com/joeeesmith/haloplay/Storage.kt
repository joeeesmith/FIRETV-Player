package com.joeeesmith.haloplay

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import android.webkit.WebResourceResponse
import java.io.ByteArrayInputStream
import java.io.File
import java.io.InputStream
import java.security.KeyStore
import java.util.concurrent.Callable
import java.util.concurrent.ExecutorService
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/** The saved login, encrypted with a key that never leaves the phone's own secure key store. */
object Vault {
    private const val ALIAS = "halo_connection"
    private fun prefs(c: Context) = c.getSharedPreferences("connection", Context.MODE_PRIVATE)
    private fun key(): SecretKey {
        val ks = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        (ks.getEntry(ALIAS, null) as? KeyStore.SecretKeyEntry)?.let { return it.secretKey }
        return KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore").apply {
            init(KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build())
        }.generateKey()
    }
    private fun b64(b: ByteArray) = Base64.encodeToString(b, Base64.NO_WRAP)
    fun save(c: Context, json: String) {
        val x = Cipher.getInstance("AES/GCM/NoPadding").apply { init(Cipher.ENCRYPT_MODE, key()) }
        prefs(c).edit().putString("c", b64(x.iv) + ":" + b64(x.doFinal(json.toByteArray()))).commit()
    }
    fun read(c: Context): String? = try {
        prefs(c).getString("c", null)?.split(":")?.let { (iv, data) ->
            val x = Cipher.getInstance("AES/GCM/NoPadding")
            x.init(Cipher.DECRYPT_MODE, key(), GCMParameterSpec(128, Base64.decode(iv, Base64.NO_WRAP)))
            String(x.doFinal(Base64.decode(data, Base64.NO_WRAP)))
        }
    } catch (e: Exception) { null }
    fun clear(c: Context) { prefs(c).edit().clear().commit() }
}

/** JSON files (catalogue, library, settings, profiles…). */
object Store {
    fun dir(c: Context) = File(c.filesDir, "Data").apply { mkdirs() }
    fun file(c: Context, name: String) = File(dir(c), name.filter { it.isLetterOrDigit() || it == '_' || it == '-' || it == '@' } + ".json")
    private fun part(c: Context, name: String, job: Int) = File(file(c, name).path + ".$job.tmp")
    fun append(c: Context, name: String, job: Int, text: String) = part(c, name, job).appendText(text)
    fun finish(c: Context, name: String, job: Int) {
        val f = file(c, name); val tmp = part(c, name, job)
        if (!tmp.renameTo(f)) { f.delete(); if (!tmp.renameTo(f)) throw java.io.IOException("rename") }
    }
    fun drop(c: Context, name: String, job: Int) { try { part(c, name, job).delete() } catch (e: Exception) { } }
    /** Pieces left behind if the app was closed halfway through saving. */
    fun tidy(c: Context) = dir(c).listFiles()?.filter { it.name.endsWith(".tmp") }?.forEach { it.delete() }
    /** Streams a file straight into the page: the catalogue can be tens of megabytes. Waits for any write in progress. */
    fun open(c: Context, queue: ExecutorService, name: String): WebResourceResponse {
        val body: InputStream = queue.submit(Callable<InputStream> { val f = file(c, name); if (f.exists()) f.inputStream() else ByteArrayInputStream(ByteArray(0)) }).get()
        return WebResourceResponse("application/json", "utf-8", 200, "OK", mapOf("Cache-Control" to "no-store"), body)
    }
    fun size(f: File): Long = f.walkTopDown().filter { it.isFile }.sumOf { it.length() }
}
