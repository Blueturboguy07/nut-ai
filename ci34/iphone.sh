pip3 install --break-system-packages -q pillow
python3 ci34/photos.py "$RUNNER_TEMP/photos"
curl -fsSL "https://get.maestro.mobile.dev" | bash
export PATH="$PATH:$HOME/.maestro/bin"
make() {
  RT=$(xcrun simctl list runtimes available -j | python3 -c 'import json,sys; r=[x for x in json.load(sys.stdin)["runtimes"] if x["platform"]=="iOS"]; r.sort(key=lambda x:[int(n) for n in x["version"].split(".")]); print(next(x["identifier"] for x in reversed(r) if any(d["name"]==sys.argv[1] for d in x["supportedDeviceTypes"])))' "$1")
  U=$(xcrun simctl create "t-$2" "$1" "$RT"); echo "$1 $RT" >&2
  xcrun simctl boot "$U" >&2; xcrun simctl bootstatus "$U" -b >&2
  xcrun simctl spawn "$U" defaults write -g AppleLocale -string 'en_US@rg=idzzzz' >&2
  xcrun simctl spawn "$U" defaults write -g AppleLanguages -array en-US >&2
  xcrun simctl shutdown "$U" >&2; xcrun simctl boot "$U" >&2; xcrun simctl bootstatus "$U" -b >&2
  xcrun simctl spawn "$U" defaults write com.apple.keyboard.preferences DidShowContinuousPathIntroduction -bool true >&2 || true
  echo "$U"
}
R=0
A=$(make "iPhone 17 Pro" big)
python3 -u ci34/run.py ios "$RUNNER_TEMP/new/NutAI.app" iphone-new full new "$A" || R=1
python3 -u ci34/run.py ios "$RUNNER_TEMP/old/NutAI.app" iphone-old short old "$A" || R=1
xcrun simctl shutdown "$A"
B=$(make "iPhone SE (3rd generation)" small)
python3 -u ci34/run.py ios "$RUNNER_TEMP/new/NutAI.app" iphone-new-small short new "$B" || R=1
exit $R
