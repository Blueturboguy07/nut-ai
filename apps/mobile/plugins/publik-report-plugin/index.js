// Expo config plugin (SDK 51 or later): "Report a Bug" in the menu of the app's icon, iPhone and Android.
// app.config: plugins: ['./plugins/publik-report-plugin/index.js']
const fs = require('fs')
const path = require('path')
const { AndroidConfig, withAndroidManifest, withAppDelegate, withDangerousMod, withInfoPlist } = require('expo/config-plugins')

const SWIFT = `
  // publik: "Report a Bug" in the menu of the app's icon. publik-report.tsx reads the setting.
  public override func application(_ application: UIApplication, performActionFor shortcutItem: UIApplicationShortcutItem, completionHandler: @escaping (Bool) -> Void) {
    guard shortcutItem.type == "report-a-bug" else { return super.application(application, performActionFor: shortcutItem, completionHandler: completionHandler) }
    UserDefaults.standard.set(true, forKey: "publikReport")
    completionHandler(true)
  }
`
const OBJC = `// publik: "Report a Bug" in the menu of the app's icon. publik-report.tsx reads the setting.
- (void)application:(UIApplication *)application performActionForShortcutItem:(UIApplicationShortcutItem *)shortcutItem completionHandler:(void (^)(BOOL))completionHandler
{
  if (![shortcutItem.type isEqualToString:@"report-a-bug"]) return [super application:application performActionForShortcutItem:shortcutItem completionHandler:completionHandler];
  [[NSUserDefaults standardUserDefaults] setBool:YES forKey:@"publikReport"];
  completionHandler(YES);
}

`

/** Puts the method into the AppDelegate of Expo: Swift (SDK 53 or later) or Objective-C. */
function patchAppDelegate(source, language) {
  if (source.includes('"publikReport"')) return source
  const out = language === 'swift' ? source.replace(/class AppDelegate\s*:\s*ExpoAppDelegate[^{]*\{\n/, m => m + SWIFT) : source.replace(/@end\s*$/, m => OBJC + m)
  if (out === source) throw new Error('publik-report-plugin: no Expo AppDelegate found. Add the method by hand.')
  return out
}

function patchManifest(manifest) {
  const app = AndroidConfig.Manifest.getMainApplicationOrThrow(manifest), main = AndroidConfig.Manifest.getMainActivityOrThrow(manifest)
  const meta = (main['meta-data'] ??= []), old = meta.find(m => m.$['android:name'] === 'android.app.shortcuts')
  if (old && old.$['android:resource'] !== '@xml/shortcuts') throw new Error('publik-report-plugin: the app has shortcuts already. Add ours to that file by hand.')
  if (!old) meta.push({ $: { 'android:name': 'android.app.shortcuts', 'android:resource': '@xml/shortcuts' } })
  app.activity = app.activity.filter(a => a.$['android:name'] !== '.ReportShortcut')
  app.activity.push({ $: { 'android:name': '.ReportShortcut', 'android:exported': 'false', 'android:taskAffinity': '', 'android:excludeFromRecents': 'true', 'android:theme': '@android:style/Theme.NoDisplay' } })
  return manifest
}

function writeAndroidFiles(main, id) {
  const put = (from, to) => { fs.mkdirSync(path.dirname(to), { recursive: true }); fs.writeFileSync(to, fs.readFileSync(path.join(__dirname, from), 'utf8').replaceAll('com.example.app', id)) }
  put('ReportShortcut.kt', path.join(main, 'java', ...id.split('.'), 'ReportShortcut.kt'))
  put('shortcuts.xml', path.join(main, 'res/xml/shortcuts.xml'))
  put('ic_publik_bug_shortcut.xml', path.join(main, 'res/drawable/ic_publik_bug_shortcut.xml'))
  put('publik_report.xml', path.join(main, 'res/values/publik_report.xml'))
}

module.exports = config => {
  config = withInfoPlist(config, c => {
    const others = (c.modResults.UIApplicationShortcutItems ?? []).filter(i => i.UIApplicationShortcutItemType !== 'report-a-bug')
    c.modResults.UIApplicationShortcutItems = [...others, { UIApplicationShortcutItemType: 'report-a-bug', UIApplicationShortcutItemTitle: 'Report a Bug', UIApplicationShortcutItemIconSymbolName: 'ladybug' }]
    return c
  })
  config = withAppDelegate(config, c => { c.modResults.contents = patchAppDelegate(c.modResults.contents, c.modResults.language); return c })
  config = withAndroidManifest(config, c => { c.modResults = patchManifest(c.modResults); return c })
  return withDangerousMod(config, ['android', c => { writeAndroidFiles(path.join(c.modRequest.platformProjectRoot, 'app/src/main'), c.android.package); return c }])
}
Object.assign(module.exports, { patchAppDelegate, patchManifest, writeAndroidFiles })
