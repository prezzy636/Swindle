"""Patch Capacitor's generated AndroidManifest.xml with media permissions, largeHeap,
and the Google Play Services Photo Picker fallback for Android 10–12 devices."""

from pathlib import Path
import sys
import xml.etree.ElementTree as ET


def patch_manifest(manifest_path: Path) -> None:
    xml = manifest_path.read_text(encoding="utf-8")

    if "xmlns:tools=" not in xml:
        xml = xml.replace(
            '<manifest xmlns:android="http://schemas.android.com/apk/res/android">',
            '<manifest xmlns:android="http://schemas.android.com/apk/res/android" xmlns:tools="http://schemas.android.com/tools">',
        )

    perms = [
        '<uses-permission android:name="android.permission.READ_MEDIA_IMAGES" />',
        '<uses-permission android:name="android.permission.READ_EXTERNAL_STORAGE" android:maxSdkVersion="32" />',
        '<uses-permission android:name="android.permission.WRITE_EXTERNAL_STORAGE" android:maxSdkVersion="29" />',
    ]
    missing = [p for p in perms if p.split('"')[1] not in xml]
    if missing:
        xml = xml.replace("</manifest>", "    " + "\n    ".join(missing) + "\n</manifest>")

    if "android:largeHeap=" not in xml:
        xml = xml.replace("<application", '<application\n        android:largeHeap="true"', 1)

    if "com.google.android.gms.metadata.ModuleDependencies" not in xml:
        service = """
        <service
            android:name="com.google.android.gms.metadata.ModuleDependencies"
            android:enabled="false"
            android:exported="false"
            tools:ignore="MissingClass">
            <intent-filter>
                <action android:name="com.google.android.gms.metadata.MODULE_DEPENDENCIES" />
            </intent-filter>
            <meta-data android:name="photopicker_activity:required" android:value="true" />
        </service>"""
        xml = xml.replace("</application>", service + "\n    </application>", 1)

    # Validate XML before writing
    ET.fromstring(xml)
    manifest_path.write_text(xml, encoding="utf-8")
    print(f"Patched and validated {manifest_path}")


if __name__ == "__main__":
    target = Path(sys.argv[1]) if len(sys.argv) > 1 else Path("android/app/src/main/AndroidManifest.xml")
    patch_manifest(target)
