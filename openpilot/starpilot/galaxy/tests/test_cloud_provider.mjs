import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"
import { compile } from "../web/vendor/vue/vue.esm-browser.js"
globalThis.window = {}
const { CloudProviderPage, validProviderStatus } = await import("../web/js/cloud-provider.js")
const { ReverseProxySettings } = await import("../web/js/reverse-proxy.js")
import { connectRouteUrl } from "../web/js/recording-data.js"

compile(CloudProviderPage.template, { decodeEntities: v => v })
compile(ReverseProxySettings.template, { decodeEntities: v => v })

const REV = "a".repeat(64)

const baseStatus = () => ({
  active: "comma",
  selected: "comma",
  revision: REV,
  restartRequired: false,
  canSelect: true,
  custom: null,
  providers: [
    { id: "comma", label: "comma connect", url: "https://connect.comma.ai" },
    { id: "konik", label: "Konik", url: "https://stable.konik.ai" },
    { id: "drive", label: "MarkenJaden Drive", url: "https://drive.markenjaden.de" },
    { id: "custom", label: "Custom", url: "" },
  ],
})

test("validProviderStatus accepts default and custom cloud configurations", () => {
  assert.equal(validProviderStatus(baseStatus()), true)

  const customStatus = {
    ...baseStatus(),
    selected: "custom",
    restartRequired: true,
    custom: {
      api: "https://cloud.example.test:8443",
      athena: "wss://cloud.example.test:8443",
      web: "https://cloud.example.test:8443",
    },
    providers: [
      { id: "comma", label: "comma connect", url: "https://connect.comma.ai" },
      { id: "konik", label: "Konik", url: "https://stable.konik.ai" },
      { id: "drive", label: "MarkenJaden Drive", url: "https://drive.markenjaden.de" },
      { id: "custom", label: "Custom", url: "https://cloud.example.test:8443" },
    ],
  }
  assert.equal(validProviderStatus(customStatus), true)
})

test("validProviderStatus rejects missing custom entry or bad provider urls", () => {
  const twoOnly = baseStatus()
  twoOnly.providers = twoOnly.providers.slice(0, 2)
  assert.equal(validProviderStatus(twoOnly), false)

  const badCustomUrl = baseStatus()
  badCustomUrl.providers[3].url = "http://insecure.example.test"
  assert.equal(validProviderStatus(badCustomUrl), false)
})

test("connectRouteUrl validates comma, konik, drive, and custom connect URLs", () => {
  assert.equal(
    connectRouteUrl({
      routeId: "2026-10-01--12-00-00",
      provider: "comma",
      connectUrl: "https://connect.comma.ai/0123456789abcdef/2026-10-01--12-00-00",
    }),
    "https://connect.comma.ai/0123456789abcdef/2026-10-01--12-00-00",
  )

  assert.equal(
    connectRouteUrl({
      routeId: "2026-10-01--12-00-00",
      provider: "drive",
      connectUrl: "https://drive.markenjaden.de/0123456789abcdef/2026-10-01--12-00-00",
    }),
    "https://drive.markenjaden.de/0123456789abcdef/2026-10-01--12-00-00",
  )

  assert.equal(
    connectRouteUrl({
      routeId: "2026-10-01--12-00-00",
      provider: "custom",
      connectUrl: "https://cloud.example.test:8443/app/0123456789abcdef/2026-10-01--12-00-00",
    }),
    "https://cloud.example.test:8443/app/0123456789abcdef/2026-10-01--12-00-00",
  )

  assert.equal(
    connectRouteUrl({
      routeId: "2026-10-01--12-00-00",
      provider: "custom",
      connectUrl: "http://cloud.example.test/0123456789abcdef/2026-10-01--12-00-00",
    }),
    null,
  )
})

const status = { canSelect: true, revision: REV, selected: "comma", providers: [{ id: "comma", label: "comma" }, { id: "konik", label: "Konik" }] }
const calls = []
const vm = { ...CloudProviderPage.data(), status, mode: "local", unauthorized() {}, call: async body => { calls.push(body) } }
for (const [key, fn] of Object.entries(CloudProviderPage.methods)) if (key !== "call") vm[key] = fn.bind(vm)

vm.select("konik")
assert.equal(vm.pending.id, "konik", "choosing a provider asks first")
assert.equal(vm.selection, "konik")
assert.deepEqual(calls, [], "nothing is sent before confirming")
vm.cancelSelect()
assert.equal(vm.pending, null)
assert.equal(vm.selection, null, "cancel puts the select back")
vm.select("missing")
assert.equal(vm.pending, null, "unknown providers are ignored")

vm.select("konik")
await vm.apply(vm.pending.id)
assert.deepEqual(calls, [{ provider: "konik", revision: REV, confirmed: true }])
assert.equal(vm.pending, null)
assert.equal(vm.busy, false)

assert.match(ReverseProxySettings.template, /<form @submit\.prevent="confirmOpen = true">/, "saving the proxy asks first")
assert.match(ReverseProxySettings.template, /<GxConfirmDialog v-if="confirmOpen"[\s\S]*@confirm="save"/)
for (const name of ["cloud-provider.js", "reverse-proxy.js", "remote-access.js"])
  assert.doesNotMatch(readFileSync(new URL("../web/js/" + name, import.meta.url), "utf8"), /window\.confirm/, name)
console.log("Cloud provider and reverse proxy confirmations passed")
