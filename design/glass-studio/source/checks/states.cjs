const check = require('./harness.cjs')
check('states', async ({ fs, path, assert, out, p, role, click, text, goto, esc }) => {
  const records = []
  async function captureControl(locator, label) {
    const c = locator.first()
    await c.scrollIntoViewIfNeeded()
    const dimension = await c.boundingBox()
    assert.ok(dimension, label)
    const styles = async (mode) => {
      const value = await c.evaluate((e) => {
        const css = getComputedStyle(e)
        return {
          bg: css.backgroundColor,
          fg: css.color,
          border: css.borderColor,
          outline: css.outlineStyle,
          box: css.boxShadow,
          text: css.textShadow,
          filter: css.filter,
        }
      })
      if (
        value.outline !== 'none' ||
        value.box !== 'none' ||
        value.text !== 'none' ||
        value.filter.includes('drop-shadow')
      )
        throw Error(mode + ' ' + label)
      records.push({ label, mode, ...value })
    }
    await styles('at-rest')
    await c.hover()
    await styles('hover')
    await p.mouse.down()
    await styles('pressed')
    const box = await p
      .locator('dialog[open] .dialogtop')
      .first()
      .boundingBox({ timeout: 100 })
      .catch(() => null)
    await p.mouse.move(box ? box.x + 20 : 1, box ? box.y + 30 : 1)
    await p.mouse.up()
    await p.keyboard.press('Tab')
    await c.focus()
    await styles('keyboard-focus')
    await c.blur()
  }
  await goto('today')
  await captureControl(role('直接起草'), 'primary')
  await captureControl(p.locator('.pitch[aria-pressed=true]'), 'selected')
  await captureControl(p.locator('.pitch[aria-pressed=false]'), 'unselected')
  await captureControl(role('新建草稿'), 'glass')
  await captureControl(p.locator('.topnav a').nth(2), 'navigation')
  await click('全部功能')
  await p.keyboard.press('ArrowDown')
  assert.equal(await p.evaluate(() => document.activeElement.innerText), '今日选题')
  await p.keyboard.press('ArrowDown')
  assert.equal(await p.evaluate(() => document.activeElement.innerText), '写作台')
  await esc()
  await goto('states')
  await captureControl(role('保存草稿'), 'demo')
  await captureControl(p.locator('.state-rack button:disabled'), 'disabled')
  await captureControl(role('显示改动', 'switch'), 'switch')
  await captureControl(p.getByLabel('原帖链接'), 'error')
  await click('加载')
  assert.equal(
    await p
      .locator('.skeleton i')
      .first()
      .evaluate((e) => getComputedStyle(e).animationName),
    'none',
  )
  await click('空白')
  await click('清除筛选')
  await click('错误')
  await click('重新加载')
  await goto('compare')
  await captureControl(p.locator('.canvas'), 'editor')
  await captureControl(p.locator('.write-foot .toggle'), 'compare-toggle')
  await click('选用此稿')
  await captureControl(p.locator('dialog textarea'), 'modal-field')
  await p.locator('dialog textarea').fill('选动作，不替店主解释。')
  await click('选定此版并保存')
  await click('版本记录')
  assert.ok((await p.locator('dialog').innerText()).includes('选动作，不替店主解释。'))
  await esc()
  await goto('drafts')
  await p.getByPlaceholder('按标题或正文找稿').fill('not-a-draft')
  await click('清除筛选')
  await p.locator('.catalog-row').first().waitFor()
  await goto('ranks')
  await captureControl(p.locator('.time-tabs button').first(), 'filter')
  await p.keyboard.press('Meta+k')
  await p.locator('dialog [type=search]').first().fill('学校放假')
  assert.ok((await p.locator('.hits > button').count()) > 0)
  await esc()
  await goto('auto')
  await click('设置')
  await p.locator('dialog input[type=number]').last().fill('99')
  await click('保存设置')
  await click('模拟立即筛选')
  await text('没有新增选题').waitFor()
  await goto('compare')
  await click('稿件操作')
  await p.locator('dialog').getByText('AI 起草 3 版').click()
  await text('预览发送内容').waitFor()
  await click('预览三版示例')
  await p.locator('dialog .data-link').nth(1).click()
  await p.waitForSelector('.old-sheet')
  assert.ok((await p.locator('.working-sheet').innerText()).includes('明天得烤'))
  fs.writeFileSync(
    path.join(out, (process.env.NAME || 'states') + '.json'),
    JSON.stringify(records, null, 2),
  )
  console.log('state checks', records.length)
})
