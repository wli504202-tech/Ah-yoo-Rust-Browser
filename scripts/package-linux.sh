#!/bin/bash
# Package Linux deb + portable tar.gz into ../dist (Rust folder only).
set -e
cd "$(dirname "$0")/.."
BIN=src-tauri/target/release/ah-yoo-rust-browser
DIST=../dist
mkdir -p "$DIST"
# portable tar.gz
STAGE=$(mktemp -d -p ../dist)
cp "$BIN" "$STAGE/"
cp README.md docs/PORTABLE-AND-D-DRIVE.md docs/FEATURES-RUST-v0.3.4-bata.md "$STAGE/" 2>/dev/null || true
tar -czf "$DIST/Ah-yoo-Rust-Browser-0.3.4-bata-linux-x64.tar.gz" -C "$STAGE" .
# deb
DEB=$(mktemp -d -p ../dist)
mkdir -p "$DEB/DEBIAN" "$DEB/usr/bin" "$DEB/usr/share/applications" "$DEB/usr/share/icons/hicolor/512x512/apps"
cp "$BIN" "$DEB/usr/bin/ah-yoo-rust-browser"
cp ui/assets/icon-512.png "$DEB/usr/share/icons/hicolor/512x512/apps/ah-yoo-rust-browser.png"
cat > "$DEB/usr/share/applications/ah-yoo-rust-browser.desktop" <<'EOF'
[Desktop Entry]
Type=Application
Name=Ah yoo~ Rust Browser
Exec=ah-yoo-rust-browser
Icon=ah-yoo-rust-browser
Categories=Network;WebBrowser;
EOF
cat > "$DEB/DEBIAN/control" <<'EOF'
Package: ah-yoo-rust-browser
Version: 0.3.4
Section: web
Priority: optional
Architecture: amd64
Depends: libwebkit2gtk-4.1-0, libgtk-3-0, libayatana-appindicator3-1
Maintainer: Meta Muse AI & Ah yoo~ gamer
Description: Ah yoo~ Rust Browser v0.3.4-[bata] (Rust + Tauri)
EOF
chmod -R a+rX "$DEB" "$STAGE"; dpkg-deb --build --root-owner-group "$DEB" "$DIST/Ah-yoo-Rust-Browser-0.3.4-bata-linux-x64.deb"
ls -lh "$DIST"
