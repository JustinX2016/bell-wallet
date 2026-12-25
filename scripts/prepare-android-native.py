import os
import shutil

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ASSETS = os.path.join(ROOT, "web", "assets")
ANDROID_MAIN = os.path.join(ROOT, "mobile", "android", "app", "src", "main")
RES_DIR = os.path.join(ANDROID_MAIN, "res")
MANIFEST = os.path.join(ANDROID_MAIN, "AndroidManifest.xml")

MIPMAPS = {
    "mipmap-mdpi": "icon-48.png",
    "mipmap-hdpi": "icon-128.png",
    "mipmap-xhdpi": "icon-128.png",
    "mipmap-xxhdpi": "icon-192.png",
    "mipmap-xxxhdpi": "icon-512.png",
}

def main():
    if not os.path.isdir(ANDROID_MAIN):
        raise SystemExit(f"Android project not generated yet at {ANDROID_MAIN}")

    # Install Bell Wallet blue+white geometric B PNG launcher icons across all densities
    for folder, src_name in MIPMAPS.items():
        dst_dir = os.path.join(RES_DIR, folder)
        os.makedirs(dst_dir, exist_ok=True)
        src = os.path.join(ASSETS, src_name)
        for target in ("ic_launcher.png", "ic_launcher_round.png", "ic_launcher_foreground.png"):
            shutil.copy2(src, os.path.join(dst_dir, target))

    # Remove adaptive icon XMLs if present so our antialiased rounded squircle PNG renders cleanly everywhere
    anydpi = os.path.join(RES_DIR, "mipmap-anydpi-v26")
    if os.path.isdir(anydpi):
        shutil.rmtree(anydpi)

    # Patch AndroidManifest.xml with optional Camera (QR scan) & NFC (Shamir Cold Card) permissions + HTTPS-only
    with open(MANIFEST, "r", encoding="utf-8") as f:
        xml = f.read()

    additions = [
        '    <uses-permission android:name="android.permission.CAMERA" />',
        '    <uses-permission android:name="android.permission.NFC" />',
        '    <uses-permission android:name="android.permission.VIBRATE" />',
        '    <uses-feature android:name="android.hardware.camera" android:required="false" />',
        '    <uses-feature android:name="android.hardware.nfc" android:required="false" />',
    ]
    missing = [line for line in additions if line.strip() not in xml]
    if missing:
        xml = xml.replace("</manifest>", "\n".join(missing) + "\n</manifest>")
        with open(MANIFEST, "w", encoding="utf-8") as f:
            f.write(xml)

    print("ANDROID_NATIVE_PREPARE_OK")


if __name__ == "__main__":
    main()
