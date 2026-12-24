plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

val number = (System.getenv("VERSION_CODE") ?: "1").toInt()

android {
    namespace = "com.joeeesmith.haloplay"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.joeeesmith.haloplay"
        minSdk = 24          // Android 7 and later
        targetSdk = 34
        versionCode = number
        versionName = "1.1.$number"
        // Phones and tablets are ARM. The test build adds x86_64 for the emulator.
        ndk { abiFilters += (System.getenv("ABIS") ?: "arm64-v8a,armeabi-v7a").split(",") }
    }

    signingConfigs {
        create("release") {
            val ks = System.getenv("KEYSTORE_FILE")
            if (ks != null && file(ks).exists()) {
                storeFile = file(ks)
                storePassword = System.getenv("KEYSTORE_PASSWORD")
                keyAlias = System.getenv("KEY_ALIAS")
                keyPassword = System.getenv("KEY_PASSWORD")
            }
        }
    }
    buildFeatures { buildConfig = true }
    buildTypes {
        release {
            isMinifyEnabled = false
            val rel = signingConfigs.getByName("release")
            signingConfig = if (rel.storeFile != null) rel else signingConfigs.getByName("debug")
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    packaging {
        jniLibs { useLegacyPackaging = true } // smaller download
        resources.excludes += setOf("META-INF/*.kotlin_module", "META-INF/LICENSE*")
    }
}
kotlin { compilerOptions { jvmTarget.set(org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17) } }

dependencies {
    val media3 = "1.4.1"
    implementation("androidx.media3:media3-exoplayer:$media3")
    implementation("androidx.media3:media3-exoplayer-hls:$media3")
    implementation("androidx.media3:media3-ui:$media3")
    implementation("androidx.media3:media3-datasource-okhttp:$media3")
    implementation("androidx.core:core:1.13.1")
    implementation("androidx.webkit:webkit:1.11.0")
    // VLC plays what the phone's own decoders can't: Dolby sound without a licence, AVI and so on. LGPL 2.1.
    implementation("org.videolan.android:libvlc-all:3.7.6")
}
