# Patches iOS Info.plist with CoreNFC, Camera (SEP-7 QR), and FaceID usage descriptions for App Store / TestFlight readiness
import os
import plistlib

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PLIST = os.path.join(ROOT, "mobile", "ios", "App", "App", "Info.plist")

REQUIRED_KEYS = {
    "NSCameraUsageDescription": "Bell Wallet uses the camera on-device solely to scan Stellar SEP-7 payment QR codes.",
    "NFCReaderUsageDescription": "Bell Wallet uses NFC to write and read offline GF(256) Shamir 2-of-3 Cold Card recovery shares.",
    "NSFaceIDUsageDescription": "Bell Wallet uses Face ID to unlock your post-quantum smart wallet and sign passkey transactions.",
}

def main():
    if not os.path.exists(PLIST):
        raise SystemExit(f"iOS Info.plist not found at {PLIST}")
    with open(PLIST, "rb") as f:
        data = plistlib.load(f)
    for k, v in REQUIRED_KEYS.items():
        data[k] = v
    with open(PLIST, "wb") as f:
        plistlib.dump(data, f)
    print("IOS_NATIVE_PREPARE_OK keys=", list(REQUIRED_KEYS.keys()))


if __name__ == "__main__":
    main()
