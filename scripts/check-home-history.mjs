import assert from 'node:assert/strict'

export async function checkHomeHistory(page, base, seeded) {
  const key = 'apihub-recent-checks-v1'
  const original = seeded ? JSON.stringify([{ inn: '7721581040', name: 'Компания из старого профиля' }]) : null
  await page.goto(`${base}/`)
  await page.evaluate(({key, original}) => {
    if (original === null) localStorage.removeItem(key)
    else localStorage.setItem(key, original)
  }, {key, original})
  const verify = async () => {
    await page.waitForFunction(() => !!document.querySelector('#__nuxt')?.__vue_app__)
    assert.equal(await page.locator('.ls-recent,.ls-side,#ls-recent-title').count(), 0)
    assert.doesNotMatch(await page.locator('body').innerText(), /Недавние проверки|Компания из старого профиля/)
    assert.equal(await page.evaluate(k => localStorage.getItem(k), key), original)
  }
  await page.reload()
  await verify()
  await page.fill('#ls-query', '7017097811')
  await page.locator('.ls-submit').click()
  await page.waitForURL('**/party/7017097811*')
  await page.goto(`${base}/`)
  await verify()
  await page.reload()
  await verify()
}
