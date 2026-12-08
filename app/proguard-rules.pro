# JavaScript bridge methods are called by name from the web UI.
-keepclassmembers class com.iptvplayer.tv.Bridge {
    @android.webkit.JavascriptInterface <methods>;
}
-keepattributes JavascriptInterface
