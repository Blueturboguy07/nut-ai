set -e
cd "$(dirname "$0")/.."
sed -i.bak "s#^export const GEMINI_BASE_URL = .*#export const GEMINI_BASE_URL = 'http://127.0.0.1:8791'#" packages/prompt/src/providers.ts
L='apps/mobile/app/(tabs)/_layout.tsx'
node -e '
  const fs = require("fs"); const f = process.argv[1]; let t = fs.readFileSync(f, "utf8")
  const a = t
  t = t.replace("import { startScan } from", "import { useEffect } from \x27react\x27\nimport { runCiCase } from \x27../../src/ci-case\x27\nimport { startScan } from")
  t = t.replace(/(export default function TabLayout\(\) \{\n)/, "$1  useEffect(() => void runCiCase(), [])\n")
  if (t.split("runCiCase").length !== 3) throw new Error("the hook did not fit")
  fs.writeFileSync(f, t)' "$L"
grep -q "127.0.0.1:8791" packages/prompt/src/providers.ts
find packages/prompt/src -name '*.bak' -delete
