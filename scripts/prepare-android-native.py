# Bell Wallet Android Native Hardening & Plugin Generator (v4.8.0)
# Patches generated Capacitor Android project idempotently with all 7 product upgrades:
#   1. BellHardwareAuthPlugin.java - StrongBox / AndroidKeyStore AES-GCM + BiometricPrompt CryptoObject wrapping
#   2. BellQrScannerPlugin.java    - Native CameraX + MLKit BarcodeScanning (single & 60fps multi-frame bcs2:)
#   3. App Links support           - https://bell.astroteam.site/402/p/* + /.well-known/assetlinks.json
#   4. BellNfcPlugin.java          - NFC Reader/Writer for Cold Card & Shamir shares
#   5. WalletConnect / SEP-43 URI  - `wc:` deep link scheme in AndroidManifest.xml
#   6. BellIntegrityPlugin.java    - Play Integrity API + device tamper posture + R8/ProGuard + domain NSC
#   7. BellVaultWidgetProvider.java + BellWidgetPlugin.java + Widget XML + POST_NOTIFICATIONS
#
# Supports `--dry-run-dir <path>` pointing to either `app/` OR `app/src/main`.

import argparse
import os
import re
import shutil

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ASSETS = os.path.join(ROOT, "web", "assets")

MIPMAPS = {
    "mipmap-mdpi": "icon-48.png",
    "mipmap-hdpi": "icon-128.png",
    "mipmap-xhdpi": "icon-128.png",
    "mipmap-xxhdpi": "icon-192.png",
    "mipmap-xxxhdpi": "icon-512.png",
}

PERMISSIONS = [
    '    <uses-permission android:name="android.permission.INTERNET" />',
    '    <uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />',
    '    <uses-permission android:name="android.permission.CAMERA" />',
    '    <uses-permission android:name="android.permission.NFC" />',
    '    <uses-permission android:name="android.permission.VIBRATE" />',
    '    <uses-permission android:name="android.permission.USE_BIOMETRIC" />',
    '    <uses-permission android:name="android.permission.POST_NOTIFICATIONS" />',
    '    <uses-feature android:name="android.hardware.camera" android:required="false" />',
    '    <uses-feature android:name="android.hardware.nfc" android:required="false" />',
]

DEEP_LINK_INTENT = """
            <!-- Bell Wallet Deep Links & App Links (SEP-7 + Bell 402 Paywall + WalletConnect v2) -->
            <intent-filter>
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
                <data android:scheme="stellar" />
                <data android:scheme="web+stellar" />
                <data android:scheme="bellwallet" />
                <data android:scheme="wc" />
            </intent-filter>
            <intent-filter android:autoVerify="true">
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
                <data android:scheme="https" android:host="bell.astroteam.site" android:pathPrefix="/402/p/" />
            </intent-filter>"""

WIDGET_RECEIVER = """
        <receiver
            android:name=".BellVaultWidgetProvider"
            android:exported="true"
            android:label="Bell Quantum Vault">
            <intent-filter>
                <action android:name="android.appwidget.action.APPWIDGET_UPDATE" />
            </intent-filter>
            <meta-data
                android:name="android.appwidget.provider"
                android:resource="@xml/bell_vault_widget_info" />
        </receiver>"""

NETWORK_SECURITY_CONFIG_XML = """<?xml version="1.0" encoding="utf-8"?>
<network-security-config>
    <base-config cleartextTrafficPermitted="false">
        <trust-anchors>
            <certificates src="system" />
        </trust-anchors>
    </base-config>
    <domain-config cleartextTrafficPermitted="false">
        <domain includeSubdomains="true">bell.astroteam.site</domain>
        <domain includeSubdomains="false">soroban-testnet.stellar.org</domain>
        <domain includeSubdomains="false">horizon-testnet.stellar.org</domain>
        <domain includeSubdomains="false">mainnet.sorobanrpc.com</domain>
        <domain includeSubdomains="false">horizon.stellar.org</domain>
        <trust-anchors>
            <certificates src="system" />
        </trust-anchors>
    </domain-config>
</network-security-config>
"""

WIDGET_INFO_XML = """<?xml version="1.0" encoding="utf-8"?>
<appwidget-provider xmlns:android="http://schemas.android.com/apk/res/android"
    android:minWidth="180dp"
    android:minHeight="110dp"
    android:targetCellWidth="3"
    android:targetCellHeight="2"
    android:updatePeriodMillis="1800000"
    android:initialLayout="@layout/widget_bell_vault"
    android:resizeMode="horizontal|vertical"
    android:widgetCategory="home_screen" />
"""

WIDGET_BG_XML = """<?xml version="1.0" encoding="utf-8"?>
<shape xmlns:android="http://schemas.android.com/apk/res/android" android:shape="rectangle">
    <solid android:color="#0d1424" />
    <corners android:radius="16dp" />
    <stroke android:width="1dp" android:color="#26FFFFFF" />
</shape>
"""

WIDGET_LAYOUT_XML = """<?xml version="1.0" encoding="utf-8"?>
<LinearLayout xmlns:android="http://schemas.android.com/apk/res/android"
    android:id="@+id/widget_root"
    android:layout_width="match_parent"
    android:layout_height="match_parent"
    android:background="@drawable/widget_bell_bg"
    android:orientation="vertical"
    android:padding="16dp">

    <LinearLayout
        android:layout_width="match_parent"
        android:layout_height="wrap_content"
        android:orientation="horizontal"
        android:gravity="center_vertical">

        <TextView
            android:id="@+id/widget_title"
            android:layout_width="0dp"
            android:layout_height="wrap_content"
            android:layout_weight="1"
            android:text="Bell Quantum Vault"
            android:textColor="#f8fafc"
            android:textSize="13sp"
            android:textStyle="bold" />

        <TextView
            android:id="@+id/widget_mode"
            android:layout_width="wrap_content"
            android:layout_height="wrap_content"
            android:text="STANDARD"
            android:textColor="#93c5fd"
            android:textSize="10sp"
            android:textStyle="bold" />
    </LinearLayout>

    <TextView
        android:id="@+id/widget_cap_label"
        android:layout_width="match_parent"
        android:layout_height="wrap_content"
        android:layout_marginTop="10dp"
        android:text="Daily Spending Cap: 0%"
        android:textColor="#cbd5e1"
        android:textSize="12sp" />

    <ProgressBar
        android:id="@+id/widget_cap_bar"
        style="?android:attr/progressBarStyleHorizontal"
        android:layout_width="match_parent"
        android:layout_height="6dp"
        android:layout_marginTop="6dp"
        android:max="100"
        android:progress="0"
        android:progressTint="#1466ff" />

    <TextView
        android:id="@+id/widget_undo"
        android:layout_width="match_parent"
        android:layout_height="wrap_content"
        android:layout_marginTop="10dp"
        android:text="Undo Send: Idle"
        android:textColor="#94a3b8"
        android:textSize="11sp" />
</LinearLayout>
"""

PROGUARD_RULES = """# Bell Wallet Android v4.8.0 - R8 / ProGuard Keep Rules
-keep class site.astroteam.bellwallet.** { *; }
-keep @com.getcapacitor.annotation.CapacitorPlugin class * { *; }
-keepclassmembers class * {
    @com.getcapacitor.PluginMethod <methods>;
    @com.getcapacitor.annotation.PermissionCallback <methods>;
}
# MLKit Barcode Scanning
-keep class com.google.mlkit.vision.barcode.** { *; }
-keep class com.google.android.gms.internal.mlkit_vision_barcode.** { *; }
# Google Play Integrity
-keep class com.google.android.play.core.integrity.** { *; }
# Keep stack trace line numbers for crash diagnostics
-keepattributes SourceFile,LineNumberTable
-renamesourcefileattribute SourceFile
"""

GRADLE_DEPS = [
    'implementation "androidx.biometric:biometric:1.1.0"',
    'implementation "androidx.camera:camera-core:1.3.4"',
    'implementation "androidx.camera:camera-camera2:1.3.4"',
    'implementation "androidx.camera:camera-lifecycle:1.3.4"',
    'implementation "androidx.camera:camera-view:1.3.4"',
    'implementation "com.google.mlkit:barcode-scanning:17.2.0"',
    'implementation "com.google.android.play:integrity:1.4.0"',
]

HARDENED_MAIN_ACTIVITY = """package site.astroteam.bellwallet;

import android.graphics.Color;
import android.os.Bundle;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.WebSettings;
import android.webkit.WebView;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(BellHardwareAuthPlugin.class);
        registerPlugin(BellQrScannerPlugin.class);
        registerPlugin(BellNfcPlugin.class);
        registerPlugin(BellIntegrityPlugin.class);
        registerPlugin(BellWidgetPlugin.class);
        super.onCreate(savedInstanceState);
        Window window = getWindow();
        if (window != null) {
            // Prevent screenshots & recents-switcher preview leaks of private vault state
            window.setFlags(
                WindowManager.LayoutParams.FLAG_SECURE,
                WindowManager.LayoutParams.FLAG_SECURE
            );
            // Match Bell Wallet dark surface (#06090f)
            window.setStatusBarColor(Color.parseColor("#06090f"));
            window.setNavigationBarColor(Color.parseColor("#06090f"));
        }
        if (getBridge() != null && getBridge().getWebView() != null) {
            WebView webView = getBridge().getWebView();
            WebSettings settings = webView.getSettings();
            settings.setAllowFileAccess(false);
            settings.setAllowContentAccess(false);
            settings.setAllowFileAccessFromFileURLs(false);
            settings.setAllowUniversalAccessFromFileURLs(false);
            settings.setGeolocationEnabled(false);
            settings.setSavePassword(false);
            settings.setSaveFormData(false);
        }
    }
}
"""

HARDWARE_AUTH_PLUGIN_JAVA = """package site.astroteam.bellwallet;

import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.security.keystore.StrongBoxUnavailableException;
import android.util.Base64;
import androidx.annotation.NonNull;
import androidx.biometric.BiometricManager;
import androidx.biometric.BiometricPrompt;
import androidx.core.content.ContextCompat;
import androidx.fragment.app.FragmentActivity;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

@CapacitorPlugin(name = "BellHardwareAuth")
public class BellHardwareAuthPlugin extends Plugin {
    private static final String KEYSTORE_PROVIDER = "AndroidKeyStore";
    private static final String KEY_ALIAS = "bell_wallet_bio_aes_v1";
    private static final String PREFS_NAME = "bell_hw_vault";
    private static final String PREF_IV = "bio_iv";
    private static final String PREF_CT = "bio_ct";
    private static final String PREF_STRONGBOX = "bio_strongbox";

    private SecretKey getOrCreateKey() throws Exception {
        KeyStore ks = KeyStore.getInstance(KEYSTORE_PROVIDER);
        ks.load(null);
        if (ks.containsAlias(KEY_ALIAS)) {
            return (SecretKey) ks.getKey(KEY_ALIAS, null);
        }
        boolean hasStrongBox = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
            && getContext().getPackageManager().hasSystemFeature(PackageManager.FEATURE_STRONGBOX_KEYSTORE);
        try {
            return generateKey(hasStrongBox);
        } catch (StrongBoxUnavailableException ex) {
            return generateKey(false);
        }
    }

    private SecretKey generateKey(boolean useStrongBox) throws Exception {
        KeyGenerator kg = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, KEYSTORE_PROVIDER);
        KeyGenParameterSpec.Builder builder = new KeyGenParameterSpec.Builder(
            KEY_ALIAS,
            KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT
        )
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256)
            .setUserAuthenticationRequired(true)
            .setInvalidatedByBiometricEnrollment(true);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            builder.setUserAuthenticationParameters(0, KeyProperties.AUTH_BIOMETRIC_STRONG);
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P && useStrongBox) {
            builder.setIsStrongBoxBacked(true);
        }
        kg.init(builder.build());
        SecretKey key = kg.generateKey();
        getContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit().putBoolean(PREF_STRONGBOX, useStrongBox).apply();
        return key;
    }

    @PluginMethod
    public void isAvailable(PluginCall call) {
        BiometricManager bm = BiometricManager.from(getContext());
        int status = bm.canAuthenticate(BiometricManager.Authenticators.BIOMETRIC_STRONG);
        SharedPreferences sp = getContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        boolean hasStrongBox = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
            && getContext().getPackageManager().hasSystemFeature(PackageManager.FEATURE_STRONGBOX_KEYSTORE);
        JSObject ret = new JSObject();
        ret.put("available", status == BiometricManager.BIOMETRIC_SUCCESS);
        ret.put("strongBox", hasStrongBox);
        ret.put("enrolled", sp.contains(PREF_CT) && sp.contains(PREF_IV));
        ret.put("usedStrongBox", sp.getBoolean(PREF_STRONGBOX, false));
        call.resolve(ret);
    }

    @PluginMethod
    public void wrapSecret(PluginCall call) {
        String secret = call.getString("secret", "");
        if (secret == null || secret.isEmpty()) {
            call.reject("Secret is required");
            return;
        }
        FragmentActivity activity = getActivity();
        if (activity == null) {
            call.reject("Activity unavailable");
            return;
        }
        activity.runOnUiThread(() -> {
            try {
                SecretKey key = getOrCreateKey();
                Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
                cipher.init(Cipher.ENCRYPT_MODE, key);
                BiometricPrompt.PromptInfo info = new BiometricPrompt.PromptInfo.Builder()
                    .setTitle("Enable Biometric Unlock")
                    .setSubtitle("Wrap Bell Wallet session key in Android Keystore")
                    .setNegativeButtonText("Cancel")
                    .setAllowedAuthenticators(BiometricManager.Authenticators.BIOMETRIC_STRONG)
                    .build();
                BiometricPrompt prompt = new BiometricPrompt(
                    activity,
                    ContextCompat.getMainExecutor(activity),
                    new BiometricPrompt.AuthenticationCallback() {
                        @Override
                        public void onAuthenticationSucceeded(@NonNull BiometricPrompt.AuthenticationResult result) {
                            try {
                                Cipher authCipher = result.getCryptoObject().getCipher();
                                byte[] ct = authCipher.doFinal(secret.getBytes(StandardCharsets.UTF_8));
                                byte[] iv = authCipher.getIV();
                                SharedPreferences sp = getContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
                                sp.edit()
                                    .putString(PREF_IV, Base64.encodeToString(iv, Base64.NO_WRAP))
                                    .putString(PREF_CT, Base64.encodeToString(ct, Base64.NO_WRAP))
                                    .apply();
                                JSObject ret = new JSObject();
                                ret.put("ok", true);
                                ret.put("strongBox", sp.getBoolean(PREF_STRONGBOX, false));
                                call.resolve(ret);
                            } catch (Exception ex) {
                                call.reject("Key wrapping failed: " + ex.getMessage());
                            }
                        }

                        @Override
                        public void onAuthenticationError(int errorCode, @NonNull CharSequence errString) {
                            call.reject("Biometric cancelled: " + errString);
                        }
                    }
                );
                prompt.authenticate(info, new BiometricPrompt.CryptoObject(cipher));
            } catch (Exception ex) {
                call.reject("Keystore initialization failed: " + ex.getMessage());
            }
        });
    }

    @PluginMethod
    public void unwrapSecret(PluginCall call) {
        String reason = call.getString("reason", "Unlock Bell Wallet");
        SharedPreferences sp = getContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        String ivB64 = sp.getString(PREF_IV, null);
        String ctB64 = sp.getString(PREF_CT, null);
        if (ivB64 == null || ctB64 == null) {
            call.reject("Biometric key not enrolled");
            return;
        }
        FragmentActivity activity = getActivity();
        if (activity == null) {
            call.reject("Activity unavailable");
            return;
        }
        activity.runOnUiThread(() -> {
            try {
                SecretKey key = getOrCreateKey();
                Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
                byte[] iv = Base64.decode(ivB64, Base64.NO_WRAP);
                cipher.init(Cipher.DECRYPT_MODE, key, new GCMParameterSpec(128, iv));
                BiometricPrompt.PromptInfo info = new BiometricPrompt.PromptInfo.Builder()
                    .setTitle("Bell Wallet")
                    .setSubtitle(reason)
                    .setNegativeButtonText("Use Passcode")
                    .setAllowedAuthenticators(BiometricManager.Authenticators.BIOMETRIC_STRONG)
                    .build();
                BiometricPrompt prompt = new BiometricPrompt(
                    activity,
                    ContextCompat.getMainExecutor(activity),
                    new BiometricPrompt.AuthenticationCallback() {
                        @Override
                        public void onAuthenticationSucceeded(@NonNull BiometricPrompt.AuthenticationResult result) {
                            try {
                                Cipher authCipher = result.getCryptoObject().getCipher();
                                byte[] ct = Base64.decode(ctB64, Base64.NO_WRAP);
                                byte[] plain = authCipher.doFinal(ct);
                                JSObject ret = new JSObject();
                                ret.put("ok", true);
                                ret.put("secret", new String(plain, StandardCharsets.UTF_8));
                                call.resolve(ret);
                            } catch (Exception ex) {
                                call.reject("Key unwrap failed: " + ex.getMessage());
                            }
                        }

                        @Override
                        public void onAuthenticationError(int errorCode, @NonNull CharSequence errString) {
                            call.reject("Biometric cancelled: " + errString);
                        }
                    }
                );
                prompt.authenticate(info, new BiometricPrompt.CryptoObject(cipher));
            } catch (Exception ex) {
                call.reject("Keystore decryption unavailable: " + ex.getMessage());
            }
        });
    }

    @PluginMethod
    public void clearWrappedSecret(PluginCall call) {
        try {
            getContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE).edit().clear().apply();
            KeyStore ks = KeyStore.getInstance(KEYSTORE_PROVIDER);
            ks.load(null);
            if (ks.containsAlias(KEY_ALIAS)) {
                ks.deleteEntry(KEY_ALIAS);
            }
            JSObject ret = new JSObject();
            ret.put("ok", true);
            call.resolve(ret);
        } catch (Exception ex) {
            call.reject("Failed clearing hardware key: " + ex.getMessage());
        }
    }
}
"""

QR_SCANNER_PLUGIN_JAVA = """package site.astroteam.bellwallet;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Dialog;
import android.graphics.Color;
import android.media.Image;
import android.util.Size;
import android.view.Gravity;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;
import androidx.annotation.NonNull;
import androidx.camera.core.CameraSelector;
import androidx.camera.core.ImageAnalysis;
import androidx.camera.core.ImageProxy;
import androidx.camera.core.Preview;
import androidx.camera.lifecycle.ProcessCameraProvider;
import androidx.camera.view.PreviewView;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import com.google.common.util.concurrent.ListenableFuture;
import com.google.mlkit.vision.barcode.BarcodeScanner;
import com.google.mlkit.vision.barcode.BarcodeScannerOptions;
import com.google.mlkit.vision.barcode.BarcodeScanning;
import com.google.mlkit.vision.barcode.common.Barcode;
import com.google.mlkit.vision.common.InputImage;
import java.util.TreeMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

@CapacitorPlugin(
    name = "BellQrScanner",
    permissions = { @Permission(strings = { Manifest.permission.CAMERA }, alias = "camera") }
)
public class BellQrScannerPlugin extends Plugin {
    private static final Pattern BCS2_PATTERN = Pattern.compile("^bcs2:(\\\\d+)/(\\\\d+):([0-9a-fA-F]{8}):", Pattern.CASE_INSENSITIVE);
    private PluginCall pendingCall;
    private boolean pendingMulti = false;
    private String pendingPrefix = "bcs2:";

    @PluginMethod
    public void scanSingle(PluginCall call) {
        startWithPermission(call, false, "");
    }

    @PluginMethod
    public void scanMultiFrame(PluginCall call) {
        startWithPermission(call, true, call.getString("prefix", "bcs2:"));
    }

    private void startWithPermission(PluginCall call, boolean multi, String prefix) {
        pendingCall = call;
        pendingMulti = multi;
        pendingPrefix = prefix == null ? "bcs2:" : prefix;
        if (getPermissionState("camera") != PermissionState.GRANTED) {
            requestPermissionForAlias("camera", call, "cameraPermCallback");
            return;
        }
        launchScanner(call, multi, pendingPrefix);
    }

    @PermissionCallback
    private void cameraPermCallback(PluginCall call) {
        if (getPermissionState("camera") == PermissionState.GRANTED) {
            launchScanner(call, pendingMulti, pendingPrefix);
        } else {
            call.reject("Camera permission denied");
        }
    }

    @SuppressLint("UnsafeOptInUsageError")
    private void launchScanner(PluginCall call, boolean multiFrame, String prefix) {
        if (getActivity() == null) {
            call.reject("Activity unavailable");
            return;
        }
        getActivity().runOnUiThread(() -> {
            Dialog dialog = new Dialog(getActivity(), android.R.style.Theme_Black_NoTitleBar_Fullscreen);
            FrameLayout root = new FrameLayout(getActivity());
            root.setBackgroundColor(Color.parseColor("#06090f"));

            PreviewView previewView = new PreviewView(getActivity());
            root.addView(previewView, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            ));

            LinearLayout bar = new LinearLayout(getActivity());
            bar.setOrientation(LinearLayout.VERTICAL);
            bar.setGravity(Gravity.CENTER_HORIZONTAL);
            bar.setBackgroundColor(Color.parseColor("#CC06090f"));
            bar.setPadding(36, 56, 36, 36);

            TextView status = new TextView(getActivity());
            status.setText(multiFrame ? "Cold Signer: scanning bcs2: frames…" : "Scan Stellar / x402 / Cold Signer QR");
            status.setTextColor(Color.parseColor("#f8fafc"));
            status.setTextSize(15f);
            bar.addView(status);

            Button cancel = new Button(getActivity());
            cancel.setText("Cancel");
            cancel.setOnClickListener(v -> {
                dialog.dismiss();
                call.reject("QR scan cancelled");
            });
            bar.addView(cancel);

            FrameLayout.LayoutParams barLp = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT,
                Gravity.BOTTOM
            );
            root.addView(bar, barLp);
            dialog.setContentView(root);

            ExecutorService executor = Executors.newSingleThreadExecutor();
            BarcodeScannerOptions opts = new BarcodeScannerOptions.Builder()
                .setBarcodeFormats(Barcode.FORMAT_QR_CODE)
                .build();
            BarcodeScanner scanner = BarcodeScanning.getClient(opts);
            TreeMap<Integer, String> frames = new TreeMap<>();
            AtomicBoolean done = new AtomicBoolean(false);
            final int[] expectedTotal = { 0 };
            final String[] expectedHash = { "" };

            ListenableFuture<ProcessCameraProvider> future = ProcessCameraProvider.getInstance(getActivity());
            future.addListener(() -> {
                try {
                    ProcessCameraProvider provider = future.get();
                    Preview preview = new Preview.Builder().build();
                    preview.setSurfaceProvider(previewView.getSurfaceProvider());

                    ImageAnalysis analysis = new ImageAnalysis.Builder()
                        .setTargetResolution(new Size(1280, 720))
                        .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
                        .build();

                    analysis.setAnalyzer(executor, (@NonNull ImageProxy imageProxy) -> {
                        Image mediaImage = imageProxy.getImage();
                        if (mediaImage == null || done.get()) {
                            imageProxy.close();
                            return;
                        }
                        InputImage image = InputImage.fromMediaImage(mediaImage, imageProxy.getImageInfo().getRotationDegrees());
                        scanner.process(image)
                            .addOnSuccessListener(barcodes -> {
                                if (done.get()) return;
                                for (Barcode bc : barcodes) {
                                    String raw = bc.getRawValue();
                                    if (raw == null || raw.isEmpty()) continue;
                                    if (!multiFrame) {
                                        if (done.compareAndSet(false, true)) {
                                            JSObject ret = new JSObject();
                                            ret.put("rawValue", raw);
                                            getActivity().runOnUiThread(() -> {
                                                dialog.dismiss();
                                                call.resolve(ret);
                                            });
                                        }
                                        return;
                                    }
                                    if (raw.startsWith(prefix)) {
                                        Matcher m = BCS2_PATTERN.matcher(raw);
                                        if (!m.find()) continue;
                                        int idx = Integer.parseInt(m.group(1));
                                        int total = Integer.parseInt(m.group(2));
                                        String hash = m.group(3).toLowerCase();
                                        if (idx < 1 || idx > total || total > 200) continue;
                                        if (expectedTotal[0] == 0) {
                                            expectedTotal[0] = total;
                                            expectedHash[0] = hash;
                                        } else if (expectedTotal[0] != total || !expectedHash[0].equals(hash)) {
                                            continue;
                                        }
                                        frames.put(idx, raw);
                                        int count = frames.size();
                                        getActivity().runOnUiThread(() ->
                                            status.setText("Cold Signer: " + count + " / " + expectedTotal[0] + " frames")
                                        );
                                        if (count == expectedTotal[0] && done.compareAndSet(false, true)) {
                                            JSArray arr = new JSArray();
                                            for (String f : frames.values()) arr.put(f);
                                            JSObject ret = new JSObject();
                                            ret.put("frames", arr);
                                            ret.put("total", expectedTotal[0]);
                                            ret.put("complete", true);
                                            getActivity().runOnUiThread(() -> {
                                                dialog.dismiss();
                                                call.resolve(ret);
                                            });
                                        }
                                    }
                                }
                            })
                            .addOnCompleteListener(task -> imageProxy.close());
                    });

                    provider.unbindAll();
                    provider.bindToLifecycle((androidx.lifecycle.LifecycleOwner) getActivity(), CameraSelector.DEFAULT_BACK_CAMERA, preview, analysis);
                    dialog.setOnDismissListener(d -> {
                        try { provider.unbindAll(); } catch (Exception ignored) {}
                        scanner.close();
                        executor.shutdown();
                    });
                } catch (Exception ex) {
                    dialog.dismiss();
                    call.reject("CameraX failed: " + ex.getMessage());
                }
            }, ContextCompat.getMainExecutor(getActivity()));

            dialog.show();
        });
    }
}
"""

NFC_PLUGIN_JAVA = """package site.astroteam.bellwallet;

import android.app.Activity;
import android.nfc.NdefMessage;
import android.nfc.NdefRecord;
import android.nfc.NfcAdapter;
import android.nfc.Tag;
import android.nfc.tech.Ndef;
import android.os.Handler;
import android.os.Looper;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.concurrent.atomic.AtomicBoolean;

@CapacitorPlugin(name = "BellNfc")
public class BellNfcPlugin extends Plugin {
    private static final int MAX_READ_BYTES = 8192;
    private static final int MAX_WRITE_BYTES = 4096;
    private static final int READER_FLAGS =
        NfcAdapter.FLAG_READER_NFC_A
        | NfcAdapter.FLAG_READER_NFC_B
        | NfcAdapter.FLAG_READER_NFC_F
        | NfcAdapter.FLAG_READER_NFC_V;

    @PluginMethod
    public void isAvailable(PluginCall call) {
        NfcAdapter adapter = NfcAdapter.getDefaultAdapter(getContext());
        JSObject ret = new JSObject();
        ret.put("supported", adapter != null);
        ret.put("enabled", adapter != null && adapter.isEnabled());
        call.resolve(ret);
    }

    @PluginMethod
    public void readPayload(PluginCall call) {
        Activity activity = getActivity();
        NfcAdapter adapter = NfcAdapter.getDefaultAdapter(getContext());
        if (activity == null || adapter == null || !adapter.isEnabled()) {
            call.reject("NFC is unavailable or disabled on this device");
            return;
        }
        int timeoutMs = Math.max(3000, Math.min(60000, call.getInt("timeoutMs", 15000)));
        AtomicBoolean done = new AtomicBoolean(false);
        Handler handler = new Handler(Looper.getMainLooper());
        Runnable timeoutTask = () -> {
            if (done.compareAndSet(false, true)) {
                try { adapter.disableReaderMode(activity); } catch (Exception ignored) {}
                call.reject("NFC tap timed out");
            }
        };
        handler.postDelayed(timeoutTask, timeoutMs);

        adapter.enableReaderMode(activity, (Tag tag) -> {
            if (done.get()) return;
            try {
                Ndef ndef = Ndef.get(tag);
                if (ndef == null) return;
                ndef.connect();
                NdefMessage msg = ndef.getNdefMessage();
                ndef.close();
                if (msg == null || msg.getRecords() == null || msg.getRecords().length == 0) return;
                NdefRecord rec = msg.getRecords()[0];
                byte[] raw = rec.getPayload();
                if (raw == null || raw.length == 0 || raw.length > MAX_READ_BYTES) return;
                String text;
                String mime = new String(rec.getType(), StandardCharsets.US_ASCII);
                if (rec.getTnf() == NdefRecord.TNF_WELL_KNOWN && Arrays.equals(rec.getType(), NdefRecord.RTD_TEXT)) {
                    int langLen = raw[0] & 0x3F;
                    text = new String(raw, 1 + langLen, raw.length - 1 - langLen, StandardCharsets.UTF_8);
                    mime = "text/plain";
                } else {
                    text = new String(raw, StandardCharsets.UTF_8);
                }
                if (done.compareAndSet(false, true)) {
                    handler.removeCallbacks(timeoutTask);
                    try { adapter.disableReaderMode(activity); } catch (Exception ignored) {}
                    JSObject ret = new JSObject();
                    ret.put("payload", text);
                    ret.put("mimeType", mime);
                    call.resolve(ret);
                }
            } catch (Exception ex) {
                if (done.compareAndSet(false, true)) {
                    handler.removeCallbacks(timeoutTask);
                    try { adapter.disableReaderMode(activity); } catch (Exception ignored) {}
                    call.reject("NFC read error: " + ex.getMessage());
                }
            }
        }, READER_FLAGS, null);
    }

    @PluginMethod
    public void writePayload(PluginCall call) {
        String payload = call.getString("payload", "");
        String mimeType = call.getString("mimeType", "application/vnd.bellwallet.cold");
        if (payload == null || payload.isEmpty()) {
            call.reject("Payload is required");
            return;
        }
        byte[] bytes = payload.getBytes(StandardCharsets.UTF_8);
        if (bytes.length > MAX_WRITE_BYTES) {
            call.reject("Payload exceeds 4096-byte NFC cap");
            return;
        }
        Activity activity = getActivity();
        NfcAdapter adapter = NfcAdapter.getDefaultAdapter(getContext());
        if (activity == null || adapter == null || !adapter.isEnabled()) {
            call.reject("NFC is unavailable or disabled on this device");
            return;
        }
        AtomicBoolean done = new AtomicBoolean(false);
        Handler handler = new Handler(Looper.getMainLooper());
        Runnable timeoutTask = () -> {
            if (done.compareAndSet(false, true)) {
                try { adapter.disableReaderMode(activity); } catch (Exception ignored) {}
                call.reject("NFC write timed out");
            }
        };
        handler.postDelayed(timeoutTask, 15000);

        adapter.enableReaderMode(activity, (Tag tag) -> {
            if (done.get()) return;
            try {
                Ndef ndef = Ndef.get(tag);
                if (ndef == null) return;
                ndef.connect();
                if (!ndef.isWritable()) {
                    ndef.close();
                    throw new IllegalStateException("NFC card is read-only");
                }
                NdefRecord rec = NdefRecord.createMime(mimeType, bytes);
                NdefMessage msg = new NdefMessage(new NdefRecord[] { rec });
                if (msg.getByteArrayLength() > ndef.getMaxSize()) {
                    ndef.close();
                    throw new IllegalStateException("Payload exceeds card capacity");
                }
                ndef.writeNdefMessage(msg);
                ndef.close();
                if (done.compareAndSet(false, true)) {
                    handler.removeCallbacks(timeoutTask);
                    try { adapter.disableReaderMode(activity); } catch (Exception ignored) {}
                    JSObject ret = new JSObject();
                    ret.put("ok", true);
                    ret.put("bytesWritten", bytes.length);
                    call.resolve(ret);
                }
            } catch (Exception ex) {
                if (done.compareAndSet(false, true)) {
                    handler.removeCallbacks(timeoutTask);
                    try { adapter.disableReaderMode(activity); } catch (Exception ignored) {}
                    call.reject("NFC write error: " + ex.getMessage());
                }
            }
        }, READER_FLAGS, null);
    }
}
"""

INTEGRITY_PLUGIN_JAVA = """package site.astroteam.bellwallet;

import android.content.pm.ApplicationInfo;
import android.os.Build;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.play.core.integrity.IntegrityManager;
import com.google.android.play.core.integrity.IntegrityManagerFactory;
import com.google.android.play.core.integrity.IntegrityTokenRequest;
import java.io.File;

@CapacitorPlugin(name = "BellIntegrity")
public class BellIntegrityPlugin extends Plugin {
    private static final String[] SU_PATHS = {
        "/system/bin/su",
        "/system/xbin/su",
        "/sbin/su",
        "/system/app/Superuser.apk"
    };

    private boolean hasSuBinary() {
        for (String p : SU_PATHS) {
            if (new File(p).exists()) return true;
        }
        return false;
    }

    @PluginMethod
    public void checkEnvironment(PluginCall call) {
        boolean isDebuggable = (getContext().getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0;
        boolean isTestKeys = Build.TAGS != null && Build.TAGS.contains("test-keys");
        boolean hasSu = hasSuBinary();
        boolean playReady = false;
        try {
            IntegrityManager mgr = IntegrityManagerFactory.create(getContext());
            playReady = mgr != null;
        } catch (Throwable ignored) {
            playReady = false;
        }
        boolean clean = !isTestKeys && !hasSu;
        JSObject ret = new JSObject();
        ret.put("supported", true);
        ret.put("isDebuggable", isDebuggable);
        ret.put("isTestKeys", isTestKeys);
        ret.put("hasSuBinary", hasSu);
        ret.put("playServicesReady", playReady);
        ret.put("verdict", clean ? "clean" : "warn");
        call.resolve(ret);
    }

    @PluginMethod
    public void requestIntegrityToken(PluginCall call) {
        String nonce = call.getString("nonce", "");
        String projectStr = call.getString("cloudProjectNumber", "");
        if (nonce == null || nonce.isEmpty() || projectStr == null || projectStr.isEmpty()) {
            JSObject ret = new JSObject();
            ret.put("ok", false);
            ret.put("reason", "cloud_project_unconfigured");
            call.resolve(ret);
            return;
        }
        try {
            long projectNumber = Long.parseLong(projectStr);
            IntegrityManager mgr = IntegrityManagerFactory.create(getContext());
            IntegrityTokenRequest req = IntegrityTokenRequest.builder()
                .setNonce(nonce)
                .setCloudProjectNumber(projectNumber)
                .build();
            mgr.requestIntegrityToken(req)
                .addOnSuccessListener(resp -> {
                    JSObject ret = new JSObject();
                    ret.put("ok", true);
                    ret.put("token", resp.token());
                    call.resolve(ret);
                })
                .addOnFailureListener(ex -> {
                    JSObject ret = new JSObject();
                    ret.put("ok", false);
                    ret.put("reason", ex.getMessage());
                    call.resolve(ret);
                });
        } catch (Throwable ex) {
            JSObject ret = new JSObject();
            ret.put("ok", false);
            ret.put("reason", ex.getMessage());
            call.resolve(ret);
        }
    }
}
"""

WIDGET_PLUGIN_JAVA = """package site.astroteam.bellwallet;

import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "BellWidget")
public class BellWidgetPlugin extends Plugin {
    public static final String PREFS = "bell_widget_state";

    @PluginMethod
    public void updateWidgetState(PluginCall call) {
        // Privacy invariant: strictly non-sensitive operational fields only (no balance or address)
        String mode = String.valueOf(call.getString("mode", "STANDARD"));
        if (mode.length() > 24) mode = mode.substring(0, 24);
        int capPercent = Math.max(0, Math.min(100, call.getInt("capPercent", 0)));
        boolean undoActive = Boolean.TRUE.equals(call.getBoolean("undoActive", false));
        int undoEtaSec = Math.max(0, call.getInt("undoEtaSec", 0));
        String network = "mainnet".equals(call.getString("network", "testnet")) ? "mainnet" : "testnet";

        SharedPreferences sp = getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        sp.edit()
            .putString("mode", mode)
            .putInt("capPercent", capPercent)
            .putBoolean("undoActive", undoActive)
            .putInt("undoEtaSec", undoEtaSec)
            .putString("network", network)
            .apply();

        AppWidgetManager mgr = AppWidgetManager.getInstance(getContext());
        ComponentName cn = new ComponentName(getContext(), BellVaultWidgetProvider.class);
        int[] ids = mgr.getAppWidgetIds(cn);
        Intent intent = new Intent(getContext(), BellVaultWidgetProvider.class);
        intent.setAction(AppWidgetManager.ACTION_APPWIDGET_UPDATE);
        intent.putExtra(AppWidgetManager.EXTRA_APPWIDGET_IDS, ids);
        getContext().sendBroadcast(intent);

        JSObject ret = new JSObject();
        ret.put("ok", true);
        call.resolve(ret);
    }
}
"""

WIDGET_PROVIDER_JAVA = """package site.astroteam.bellwallet;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.widget.RemoteViews;

public class BellVaultWidgetProvider extends AppWidgetProvider {
    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        SharedPreferences sp = context.getSharedPreferences(BellWidgetPlugin.PREFS, Context.MODE_PRIVATE);
        String mode = sp.getString("mode", "STANDARD");
        int capPct = sp.getInt("capPercent", 0);
        boolean undoActive = sp.getBoolean("undoActive", false);
        int undoEta = sp.getInt("undoEtaSec", 0);

        Intent launch = new Intent(context, MainActivity.class);
        PendingIntent pi = PendingIntent.getActivity(
            context,
            0,
            launch,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        for (int widgetId : appWidgetIds) {
            RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_bell_vault);
            views.setTextViewText(R.id.widget_mode, mode);
            views.setTextViewText(R.id.widget_cap_label, "Daily Spending Cap: " + capPct + "%");
            views.setProgressBar(R.id.widget_cap_bar, 100, capPct, false);
            views.setTextViewText(
                R.id.widget_undo,
                undoActive ? ("Undo Send: Active (" + undoEta + "s)") : "Undo Send: Idle"
            );
            views.setOnClickPendingIntent(R.id.widget_root, pi);
            appWidgetManager.updateAppWidget(widgetId, views);
        }
    }
}
"""


def write_text(path, content):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        f.write(content)


def patch_manifest(manifest_path):
    with open(manifest_path, "r", encoding="utf-8") as f:
        xml = f.read()

    if 'android:allowBackup="' in xml:
        xml = re.sub(r'android:allowBackup="[^"]*"', 'android:allowBackup="false"', xml)
    else:
        xml = xml.replace("<application", '<application android:allowBackup="false"', 1)

    if 'android:fullBackupContent="' not in xml:
        xml = xml.replace("<application", '<application android:fullBackupContent="false"', 1)

    if 'android:usesCleartextTraffic="' in xml:
        xml = re.sub(r'android:usesCleartextTraffic="[^"]*"', 'android:usesCleartextTraffic="false"', xml)
    else:
        xml = xml.replace("<application", '<application android:usesCleartextTraffic="false"', 1)

    if 'android:networkSecurityConfig="' not in xml:
        xml = xml.replace("<application", '<application android:networkSecurityConfig="@xml/network_security_config"', 1)

    missing = [line for line in PERMISSIONS if line.strip() not in xml]
    if missing:
        xml = xml.replace("</manifest>", "\n".join(missing) + "\n</manifest>")

    if 'android:scheme="bellwallet"' not in xml and "</activity>" in xml:
        xml = xml.replace("</activity>", f"{DEEP_LINK_INTENT}\n        </activity>", 1)
    elif 'android:scheme="wc"' not in xml and 'android:scheme="bellwallet"' in xml:
        xml = xml.replace(
            '<data android:scheme="bellwallet" />',
            '<data android:scheme="bellwallet" />\n                <data android:scheme="wc" />',
            1,
        )

    if 'android:name=".BellVaultWidgetProvider"' not in xml and "</application>" in xml:
        xml = xml.replace("</application>", f"{WIDGET_RECEIVER}\n    </application>", 1)

    with open(manifest_path, "w", encoding="utf-8") as f:
        f.write(xml)


def patch_gradle(app_dir):
    gradle_path = os.path.join(app_dir, "build.gradle")
    if not os.path.isfile(gradle_path):
        return
    with open(gradle_path, "r", encoding="utf-8") as f:
        txt = f.read()

    # Enable R8 shrinking & obfuscation inside buildTypes.release
    if "minifyEnabled false" in txt:
        txt = txt.replace("minifyEnabled false", "minifyEnabled true")
    elif "release {" in txt and "minifyEnabled true" not in txt:
        txt = txt.replace(
            "release {",
            "release {\n            minifyEnabled true\n            shrinkResources true",
            1,
        )

    if "shrinkResources true" not in txt and "minifyEnabled true" in txt:
        txt = txt.replace("minifyEnabled true", "minifyEnabled true\n            shrinkResources true", 1)

    # Inject required native Android dependencies idempotently
    missing_deps = [f"    {d}" for d in GRADLE_DEPS if d.split(":")[1] not in txt]
    if missing_deps and "dependencies {" in txt:
        txt = txt.replace("dependencies {", "dependencies {\n" + "\n".join(missing_deps), 1)

    with open(gradle_path, "w", encoding="utf-8") as f:
        f.write(txt)

    write_text(os.path.join(app_dir, "proguard-rules.pro"), PROGUARD_RULES)


def patch_java_and_resources(android_main):
    res_dir = os.path.join(android_main, "res")
    manifest = os.path.join(android_main, "AndroidManifest.xml")

    # 1. Launcher icons across all densities
    for folder, src_name in MIPMAPS.items():
        dst_dir = os.path.join(res_dir, folder)
        os.makedirs(dst_dir, exist_ok=True)
        src = os.path.join(ASSETS, src_name)
        if os.path.isfile(src):
            for target in ("ic_launcher.png", "ic_launcher_round.png", "ic_launcher_foreground.png"):
                shutil.copy2(src, os.path.join(dst_dir, target))

    anydpi = os.path.join(res_dir, "mipmap-anydpi-v26")
    if os.path.isdir(anydpi):
        shutil.rmtree(anydpi)

    # 2. Manifest
    if os.path.isfile(manifest):
        patch_manifest(manifest)

    # 3. XML & Drawable resources (Network Security Config + Privacy-Safe Widget)
    write_text(os.path.join(res_dir, "xml", "network_security_config.xml"), NETWORK_SECURITY_CONFIG_XML)
    write_text(os.path.join(res_dir, "xml", "bell_vault_widget_info.xml"), WIDGET_INFO_XML)
    write_text(os.path.join(res_dir, "drawable", "widget_bell_bg.xml"), WIDGET_BG_XML)
    write_text(os.path.join(res_dir, "layout", "widget_bell_vault.xml"), WIDGET_LAYOUT_XML)

    # 4. MainActivity + 6 Native Plugins
    java_dir = os.path.join(android_main, "java", "site", "astroteam", "bellwallet")
    write_text(os.path.join(java_dir, "MainActivity.java"), HARDENED_MAIN_ACTIVITY)
    write_text(os.path.join(java_dir, "BellHardwareAuthPlugin.java"), HARDWARE_AUTH_PLUGIN_JAVA)
    write_text(os.path.join(java_dir, "BellQrScannerPlugin.java"), QR_SCANNER_PLUGIN_JAVA)
    write_text(os.path.join(java_dir, "BellNfcPlugin.java"), NFC_PLUGIN_JAVA)
    write_text(os.path.join(java_dir, "BellIntegrityPlugin.java"), INTEGRITY_PLUGIN_JAVA)
    write_text(os.path.join(java_dir, "BellWidgetPlugin.java"), WIDGET_PLUGIN_JAVA)
    write_text(os.path.join(java_dir, "BellVaultWidgetProvider.java"), WIDGET_PROVIDER_JAVA)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--dry-run-dir", help="Mock Android app/ or app/src/main directory")
    args = parser.parse_args()

    if args.dry_run_dir:
        base = args.dry_run_dir
        if os.path.isdir(os.path.join(base, "src", "main")):
            app_dir = base
            android_main = os.path.join(base, "src", "main")
        else:
            android_main = base
            app_dir = os.path.dirname(os.path.dirname(base)) if os.path.basename(base) == "main" else None
    else:
        app_dir = os.path.join(ROOT, "mobile", "android", "app")
        android_main = os.path.join(app_dir, "src", "main")

    if not os.path.isdir(android_main):
        raise SystemExit(f"Android project not generated yet at {android_main}")

    patch_java_and_resources(android_main)
    if app_dir and os.path.isdir(app_dir):
        patch_gradle(app_dir)

    print("ANDROID_NATIVE_PREPARE_OK v4.8.0")


if __name__ == "__main__":
    main()
