// A TEST BRANCH ONLY (ci/slow-photo), never merged: one launch value starts one case against a made-up server.
import { File, Paths } from 'expo-file-system'
import { router } from 'expo-router'
import { launchValue } from '../modules/publik-launch'
import { putSetting } from './data/repo'
import { recordAiConsent } from './inference/ai-consent'
import { saveCredential } from './inference/credentials'
import { startScan } from './scan/orchestrator'
import { setPhase } from './scan/store'

const SERVER = 'http://127.0.0.1:8792'
let ran = false
export async function runCiCase(): Promise<void> {
  if (ran) return
  ran = true
  await new Promise((r) => setTimeout(r, 1500))
  const page = launchValue('NUT_PAGE')
  if (page) return router.navigate(`/${page}` as never)
  const name = launchValue('NUT_CASE')
  if (!name) return
  try {
    await saveCredential('google', { kind: 'api_key', value: `case:${name}-xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx` })
    await putSetting('provider', 'google')
    await putSetting('provider_model', '')
    if (launchValue('NUT_ASK') !== '1') await recordAiConsent('google')
    const photo = launchValue('NUT_PHOTO') || 'small'
    const to = new File(Paths.cache, `ci-${photo}-${Date.now()}.jpg`)
    await File.downloadFileAsync(`${SERVER}/${photo}.jpg`, to)
    await fetch(`${SERVER}/mark?case=${name}&photo=${photo}&file=${to.size}`)
    setPhase({ kind: 'captured', photoUri: to.uri })
    router.push('/result')
    await startScan(to.uri)
  } catch (e) {
    await fetch(`${SERVER}/error?${encodeURIComponent(String(e))}`).catch(() => undefined)
  }
}
