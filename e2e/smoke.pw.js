import { test, expect } from '@playwright/test'
import { version } from '../package.json'

// Opens every route and saves a screenshot at 1440 px and 1024 px wide into
// e2e/screenshots/<SHOT_LABEL>/. Compare two labels (e.g. "before" and
// "after") side by side when a stage changes how screens look.
const label = process.env.SHOT_LABEL || 'current'
const widths = [1440, 1024]

const staticRoutes = [
  ['home', '/'],
  ['search', '/search'],
  ['entities', '/entities'],
  ['services', '/services'],
  ['services-admin', '/services/admin'],
  ['prompts', '/prompts'],
  ['admin', '/admin'],
  ['help', '/help'],
  ['intro', '/intro'],
  ['about', '/about'],
  ['login', '/login'],
]

async function firstProjectRid(request) {
  const res = await request.get('/api/projects')
  const projects = await res.json()
  return projects.length ? projects[0]['@rid'].replace('#', '') : null
}

async function shoot(page, name) {
  for (const width of widths) {
    await page.setViewportSize({ width, height: 900 })
    await page.waitForTimeout(400)
    await page.screenshot({ path: `e2e/screenshots/${label}/${name}-${width}.png` })
  }
}

async function open(page, path) {
  const errors = []
  page.on('pageerror', (err) => errors.push(err.message))
  await page.goto(path)
  await page.waitForLoadState('networkidle').catch(() => {})
  // The floating batch panel (shown while jobs run) can cover buttons.
  await page.addStyleTag({ content: '.batch-progress-panel { display: none !important; }' })
  await expect(page.locator('.v-application')).toBeVisible()
  // A compile error shows Vite's overlay instead of failing the page.
  await expect(page.locator('vite-error-overlay')).toHaveCount(0)
  return errors
}

for (const [name, path] of staticRoutes) {
  test(`route ${name} opens`, async ({ page }) => {
    const errors = await open(page, path)
    await shoot(page, name)
    expect(errors, errors.join('\n')).toEqual([])
  })
}

test('project routes open', async ({ page, request }) => {
  const rid = await firstProjectRid(request)
  test.skip(!rid, 'backend has no projects')

  let fileRid = null
  for (const [name, sub] of [
    ['project-graph', ''],
    ['project-search', '/search'],
    ['project-entities', '/entities'],
  ]) {
    const errors = await open(page, `/project/${rid}${sub}`)
    await shoot(page, name)
    expect(errors, `${name}: ${errors.join('\n')}`).toEqual([])
    if (!sub) {
      // Remember a file node from the graph so the file viewer can be opened too.
      const node = page
        .locator('.vue-flow__node-text, .vue-flow__node-image, .vue-flow__node-pdf')
        .first()
      fileRid = (await node.count()) ? (await node.getAttribute('data-id')).replace('#', '') : null
    }
  }

  if (fileRid) {
    const errors = await open(page, `/project/${rid}/file/${fileRid}`)
    await shoot(page, 'project-file')
    expect(errors, errors.join('\n')).toEqual([])
  }
})

test('node delete asks for confirmation and can be cancelled', async ({ page, request }) => {
  const rid = await firstProjectRid(request)
  test.skip(!rid, 'backend has no projects')
  await open(page, `/project/${rid}`)

  const node = page
    .locator('.vue-flow__node-text, .vue-flow__node-image, .vue-flow__node-pdf')
    .first()
  test.skip(!(await node.count()), 'project has no file nodes')
  await node.click()
  await page
    .getByRole('complementary', { name: 'Selected item' })
    .getByRole('button', { name: 'Delete' })
    .click()

  const dialog = page.getByRole('alertdialog', { name: 'Delete node' })
  await expect(dialog).toBeVisible()
  await expect(dialog).toContainText('also deletes all of its child nodes')
  await page.waitForTimeout(400) // let the open transition finish
  await page.screenshot({ path: `e2e/screenshots/${label}/node-delete-dialog-1440.png` })

  // Cancel only: this test never deletes anything.
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(dialog).toBeHidden()
  await expect(node).toBeVisible()
})

test('help topics navigate inside the app', async ({ page }) => {
  await open(page, '/help')
  await expect(page.getByRole('heading', { level: 1, name: 'Help and tutorials' })).toBeVisible()
  await page.getByRole('navigation', { name: 'Help topics' }).getByText('Tools').click()
  await expect(page).toHaveURL(/\/help\/tools$/)
  await expect(page.locator('.help-article h2').first()).toBeVisible()
  // The backend's own help stylesheet must not leak into the app.
  expect(await page.locator('link[href*="help.css"]').count()).toBe(0)
})

test('introduction steps forward and back', async ({ page }) => {
  await open(page, '/intro')
  await expect(page.getByRole('heading', { name: '1. What is MessyDesk?' })).toBeVisible()
  await page.getByRole('button', { name: 'Next' }).click()
  await expect(page.getByRole('heading', { name: '2. Design' })).toBeVisible()
  await page.getByRole('button', { name: 'Previous' }).click()
  await expect(page.getByRole('heading', { name: '1. What is MessyDesk?' })).toBeVisible()
})

test('login page shows the SSO identity and the request button', async ({ page }) => {
  // A registered user is sent from /login to the home page, so answer the
  // session ping as for someone signed in through SSO without an account.
  await page.route(/\/api$/, (route) => route.fulfill({ status: 401, body: 'Unauthorized' }))
  await open(page, '/login')
  await page.screenshot({ path: `e2e/screenshots/${label}/login-unregistered-1440.png` })
  await expect(page.locator('.v-app-bar')).toHaveCount(0)
  await expect(page.getByText('local.user@localhost')).toBeVisible()
  // Not clicked: sending would create a permission request in the backend.
  await expect(page.locator('.login-card .v-btn')).toBeVisible()
})

test('home shows the deployed UI version', async ({ page }) => {
  await open(page, '/')
  await expect(page.getByText(`Welcome to MessyDesk v${version}!`, { exact: true })).toBeVisible()
})

test('home lists desks, sorts them and opens one', async ({ page }) => {
  await open(page, '/')
  const table = page.locator('.desk-table')
  await expect(table).toBeVisible()
  const nameHeader = table.getByRole('columnheader', { name: /Desk/ })
  await expect(nameHeader).toHaveAttribute('aria-sort', 'ascending')
  await nameHeader.getByRole('button').click()
  await expect(nameHeader).toHaveAttribute('aria-sort', 'descending')
  await table.getByRole('columnheader', { name: /Items/ }).getByRole('button').click()
  await expect(table.getByRole('columnheader', { name: /Items/ })).toHaveAttribute(
    'aria-sort',
    'ascending',
  )

  const firstDesk = table.locator('tbody tr').first().getByRole('link')
  await firstDesk.click()
  await expect(page).toHaveURL(/\/project\//)
})

test('desk dialogs open and cancel without changing anything', async ({ page }) => {
  await open(page, '/')
  const row = page.locator('.desk-table tbody tr').first()
  const deskName = (await row.getByRole('link').textContent()).trim()

  for (const [item, title] of [
    ['Rename desk', 'Rename desk'],
    ['Re-index search', 'Re-index search'],
    ['Delete desk', 'Delete desk'],
  ]) {
    await row.getByRole('button', { name: `Actions for ${deskName}` }).click()
    await page.locator('.v-overlay--active .v-list-item', { hasText: item }).click()
    const dialog = page.locator('.v-overlay--active .v-card').filter({ hasText: title })
    await expect(dialog).toBeVisible()
    if (item === 'Delete desk') {
      await expect(dialog.getByRole('button', { name: 'Delete desk' })).toBeDisabled()
      await page.waitForTimeout(400)
      await page.screenshot({ path: `e2e/screenshots/${label}/home-delete-dialog-1440.png` })
    }
    await dialog.getByRole('button', { name: 'Cancel' }).click()
    await expect(dialog).toBeHidden()
  }
})

// Creates, renames and deletes a throwaway desk. Writes to the backend, so it
// only runs with E2E_WRITE=1.
test('desk lifecycle: create, rename, delete', async ({ page }) => {
  test.skip(!process.env.E2E_WRITE, 'set E2E_WRITE=1 to run tests that change backend data')
  const name = `e2e desk ${Date.now()}`
  const renamed = `${name} renamed`

  await open(page, '/')
  await page.getByLabel('Desk name').fill(name)
  await page.getByRole('button', { name: 'Create desk' }).click()
  await expect(page).toHaveURL(/\/project\//)

  await open(page, '/')
  const row = page.locator('.desk-table tbody tr', { hasText: name })
  await row.getByRole('button', { name: `Actions for ${name}` }).click()
  await page.locator('.v-overlay--active .v-list-item', { hasText: 'Rename desk' }).click()
  const renameDialog = page.locator('.v-overlay--active .v-card').filter({ hasText: 'Rename desk' })
  await renameDialog.getByLabel('Desk name').fill(renamed)
  await renameDialog.getByRole('button', { name: 'Save' }).click()
  await expect(page.locator('.desk-table').getByRole('link', { name: renamed })).toBeVisible()

  const renamedRow = page.locator('.desk-table tbody tr', { hasText: renamed })
  await renamedRow.getByRole('button', { name: `Actions for ${renamed}` }).click()
  await page.locator('.v-overlay--active .v-list-item', { hasText: 'Delete desk' }).click()
  const deleteDialog = page.locator('.v-overlay--active .v-card').filter({ hasText: 'Delete desk' })
  await deleteDialog.getByLabel('Type the desk name to confirm').fill(renamed)
  await deleteDialog.getByRole('button', { name: 'Delete desk' }).click()
  await expect(page.locator('.desk-table').getByRole('link', { name: renamed })).toHaveCount(0)
})

test('services monitor and control load, and live refresh can pause', async ({ page }) => {
  await open(page, '/services')
  await expect(page.getByRole('heading', { level: 1, name: 'Services' })).toBeVisible()
  const live = page.getByRole('button', { name: 'Live' })
  await live.click()
  await expect(page.getByRole('button', { name: 'Paused' })).toBeVisible()
  await page.getByRole('link', { name: 'Control' }).click()
  await expect(page).toHaveURL(/\/services\/admin$/)
  await expect(page.getByRole('heading', { level: 1, name: 'Service control' })).toBeVisible()
  // Forget asks first; cancel so nothing changes.
  const forget = page.getByRole('button', { name: 'Forget' }).first()
  if (await forget.count()) {
    await forget.click()
    const dialog = page.getByRole('alertdialog', { name: 'Forget service' })
    await expect(dialog).toBeVisible()
    await dialog.getByRole('button', { name: 'Cancel' }).click()
    await expect(dialog).toBeHidden()
  }
  await page.getByRole('button', { name: 'Install' }).click()
  await expect(
    page.locator('.v-overlay--active .v-card').filter({ hasText: 'Install service' }),
  ).toBeVisible()
})

test('prompts open a new prompt form that needs a name and content', async ({ page }) => {
  await open(page, '/prompts')
  await expect(page.getByRole('heading', { level: 1, name: 'Prompts' })).toBeVisible()
  await page.getByRole('button', { name: /Add text to text prompt/i }).click()
  const dialog = page.locator('.v-overlay--active .v-card').filter({ hasText: 'New prompt' })
  await expect(dialog).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'Save' })).toBeDisabled()
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(dialog).toBeHidden()
})

test('admin tabs switch and remember the tab in the URL', async ({ page }) => {
  await open(page, '/admin')
  await expect(page.getByRole('heading', { level: 1, name: 'Admin' })).toBeVisible()
  await page.getByRole('tab', { name: 'Users' }).click()
  await expect(page).toHaveURL(/tab=users/)
  await expect(page.getByText('local.user@localhost')).toBeVisible()
  await page.reload()
  await expect(page.getByRole('tab', { name: 'Users' })).toHaveAttribute('aria-selected', 'true')
  await page.getByRole('tab', { name: 'Service groups' }).click()
  await expect(page).toHaveURL(/tab=groups/)
})

test('cruncher list opens from a file on the desk', async ({ page, request }) => {
  const rid = await firstProjectRid(request)
  test.skip(!rid, 'backend has no projects')
  await open(page, `/project/${rid}`)
  const cookie = page.locator('.vue-flow__node-text [title="Add cruncher"]').first()
  test.skip(!(await cookie.count()), 'project has no text file nodes')
  await cookie.click()
  const dialog = page
    .locator('.v-overlay--active .v-card')
    .filter({ hasText: 'Crunchers for' })
    .first()
  await expect(dialog).toBeVisible()
  await expect(dialog.getByRole('tab').first()).toBeVisible()
  await dialog.getByRole('textbox', { name: 'Search crunchers' }).fill('index')
  await page.waitForTimeout(300)
  await page.screenshot({ path: `e2e/screenshots/${label}/crunchers-search-1440.png` })
  await dialog.getByRole('textbox', { name: 'Search crunchers' }).fill('')
  await page.waitForTimeout(300)
  await page.screenshot({ path: `e2e/screenshots/${label}/crunchers-1440.png` })
  await dialog.getByRole('button', { name: 'Close' }).click()
  await expect(dialog).toBeHidden()
})

test('the old /crunchers page redirects to services', async ({ page }) => {
  await open(page, '/crunchers')
  await expect(page).toHaveURL(/\/services$/)
})

test('search runs, and remembers the query when coming back', async ({ page }) => {
  await open(page, '/search')
  const box = page.getByRole('textbox', { name: 'Search text' })
  await box.fill('kirjeet')
  await box.press('Enter')
  await expect(page.getByRole('heading', { name: 'Search: kirjeet' })).toBeVisible()
  await page.getByRole('tab', { name: 'Tags' }).click()
  await expect(page).toHaveURL(/\/entities$/)
  await page.goBack()
  await expect(page.getByRole('textbox', { name: 'Search text' })).toHaveValue('kirjeet')
  await expect(page.getByRole('heading', { name: 'Search: kirjeet' })).toBeVisible()
})

test('tags page offers a new tag dialog', async ({ page }) => {
  await open(page, '/entities')
  await expect(page.getByRole('heading', { name: 'Tagged files' })).toBeVisible()
  await page.getByRole('button', { name: 'New tag' }).click()
  const dialog = page.locator('.v-overlay--active .v-card').filter({ hasText: 'New tag' }).first()
  await expect(dialog).toBeVisible()
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(dialog).toBeHidden()
})

test('search and tags work inside a desk', async ({ page, request }) => {
  const rid = await firstProjectRid(request)
  test.skip(!rid, 'backend has no projects')
  await open(page, `/project/${rid}/search`)
  await expect(page.getByRole('combobox', { name: 'Desks' })).toHaveCount(0)
  await page.getByRole('tab', { name: 'Tags' }).click()
  await expect(page).toHaveURL(new RegExp(`/project/${rid.replace(':', '\\:')}/entities$`))
  await expect(page.getByRole('heading', { name: 'Tagged files' })).toBeVisible()
})

test('picking a tag lists its files and can be undone', async ({ page }) => {
  await open(page, '/entities')
  const firstType = page.locator('.tags-page__side .v-expansion-panel').first()
  test.skip(!(await firstType.count()), 'no manual tags on this backend')
  await firstType.locator('.v-expansion-panel-title').click()
  const chip = firstType.locator('.v-chip').first()
  const tagLabel = (await chip.textContent()).trim()
  await chip.click()
  await expect(page.getByRole('heading', { name: `Tags: ${tagLabel}` })).toBeVisible()
  await page.screenshot({ path: `e2e/screenshots/${label}/tags-selected-1440.png` })
  await page.getByLabel('Selected tags').locator('.v-chip__close').first().click()
  await expect(page.getByRole('heading', { name: 'Tagged files' })).toBeVisible()
})

async function firstTextFile(page, rid) {
  await open(page, `/project/${rid}`)
  const node = page.locator('.vue-flow__node-text').first()
  return (await node.count()) ? (await node.getAttribute('data-id')).replace('#', '') : null
}

test('file viewer shows a text file with lineage, tools and markdown', async ({
  page,
  request,
}) => {
  const rid = await firstProjectRid(request)
  test.skip(!rid, 'backend has no projects')
  const fileRid = await firstTextFile(page, rid)
  test.skip(!fileRid, 'project has no text files')

  await open(page, `/project/${rid}/file/${fileRid}`)
  await expect(page.locator('pre.text-display--plain')).toBeVisible()
  await expect(page.getByRole('complementary', { name: 'Lineage' })).toContainText('Lineage')
  const tools = page.getByRole('complementary', { name: 'File tools' })
  await expect(tools.getByRole('link', { name: 'Open file' })).toBeVisible()

  await tools.getByLabel('Show as Markdown').check()
  await expect(page.locator('article.text-display--markdown')).toBeVisible()
  await tools.getByLabel('Show as Markdown').uncheck()

  // Quick edit opens the editor; cancel so nothing is saved.
  await tools.getByText('Quick edits').click()
  await tools.getByRole('button', { name: 'Edit text' }).click()
  await expect(page.getByRole('textbox', { name: 'Edit text' })).toBeVisible()
  await tools.getByRole('button', { name: 'Cancel edit' }).click()
  await expect(page.locator('pre.text-display--plain')).toBeVisible()
  await page.screenshot({ path: `e2e/screenshots/${label}/viewer-text-1440.png` })

  await page.getByRole('button', { name: 'Close file' }).click()
  await expect(page).toHaveURL(new RegExp(`/project/${rid.replace(':', '\\:')}$`))
})

test('file viewer keeps set browsing in the URL', async ({ page, request }) => {
  const rid = await firstProjectRid(request)
  test.skip(!rid, 'backend has no projects')
  await open(page, `/project/${rid}`)
  const setNode = page.locator('.vue-flow__node-set').first()
  test.skip(!(await setNode.count()), 'project has no sets')
  const setRid = (await setNode.getAttribute('data-id')).replace('#', '')
  const files = await (await request.get(`/api/sets/${setRid}/files?skip=0&limit=1`)).json()
  const first = files?.files?.[0]
  test.skip(!first, 'set is empty')

  const query = `browseMode=set&setRid=${setRid}&setLabel=Test%20set&fileCount=${files.file_count || 1}&skip=0`
  await open(page, `/project/${rid}/file/${first['@rid'].replace('#', '')}?${query}`)
  const bar = page.getByRole('navigation', { name: 'Browse files' })
  await expect(bar).toContainText('Test set')
  await expect(bar).toContainText(`1 / ${files.file_count || 1}`)
  await expect(bar.getByRole('button', { name: 'Previous file' })).toBeDisabled()
  await page.screenshot({ path: `e2e/screenshots/${label}/viewer-set-1440.png` })
  await bar.getByRole('button', { name: 'Back to set' }).click()
  await expect(page).toHaveURL(new RegExp(`openSet=${setRid.replace(':', '(:|%3A)')}`))
})

test('stand-alone file view opens a file outside a desk', async ({ page, request }) => {
  const rid = await firstProjectRid(request)
  test.skip(!rid, 'backend has no projects')
  const fileRid = await firstTextFile(page, rid)
  test.skip(!fileRid, 'project has no text files')
  await open(page, `/files/${fileRid}`)
  await expect(page.locator('pre.text-display--plain')).toBeVisible()
})

test('desk: select a node, open its crunchers, isolate it, and use the drawer', async ({
  page,
  request,
}) => {
  const rid = await firstProjectRid(request)
  test.skip(!rid, 'backend has no projects')
  await open(page, `/project/${rid}`)
  const panel = page.getByRole('complementary', { name: 'Selected item' })
  await expect(page.locator('.gnode__label').first()).not.toBeEmpty()
  // Handles only anchor edges: invisible and not connectable.
  const handle = page.locator('.vue-flow__handle').first()
  await expect(handle).toHaveCSS('opacity', '0')
  await expect(handle).not.toHaveClass(/connectable/)
  expect(await page.locator('.vue-flow__edge').count()).toBeGreaterThan(0)

  const node = page.locator('.vue-flow__node-text').first()
  test.skip(!(await node.count()), 'project has no text files')
  const label = (await node.locator('.gnode__label').textContent()).trim()
  await node.click()
  await expect(panel.getByRole('heading', { name: label })).toBeVisible()

  // Nodes are laid out by dagre and cannot be dragged: a drag on a node pans
  // the view, and the node keeps its place in the graph.
  await expect(node).not.toHaveClass(/draggable/)
  const position = () => node.evaluate((el) => el.style.transform)
  const before = await position()
  const box = await node.boundingBox()
  await page.mouse.move(box.x + box.width / 2, box.y + 20)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width / 2 + 150, box.y + 120, { steps: 8 })
  await page.mouse.up()
  expect(await position()).toBe(before)
  expect((await node.boundingBox()).x).not.toBe(box.x) // the view moved instead

  // Only the cookie takes a bite on hover; other buttons and links stay still.
  const tab = page.getByRole('tab', { name: 'Search' })
  await tab.hover()
  await page.waitForTimeout(250)
  expect(await tab.evaluate((el) => getComputedStyle(el).animationName)).toBe('none')

  await page.getByRole('button', { name: 'Isolate' }).click()
  await expect(page.getByRole('button', { name: 'Show all' })).toBeVisible()
  await page.getByRole('button', { name: 'Show all' }).click()

  await page.getByRole('button', { name: 'Hide processes' }).click()
  await expect(page.locator('.vue-flow__node-process:visible')).toHaveCount(0)
  await page.getByRole('button', { name: 'Show processes' }).click()

  await page.getByRole('button', { name: 'Open desk menu' }).click()
  const drawer = page.locator('.v-navigation-drawer')
  await expect(drawer.getByText('Add file')).toBeVisible()
  await drawer.getByText('Create set').click()
  const dialog = page
    .locator('.v-overlay--active .v-card')
    .filter({ hasText: 'Create set' })
    .first()
  await expect(dialog).toBeVisible()
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(dialog).toBeHidden()
})

test('desk: a set opens in the set browser and closes back to the graph', async ({
  page,
  request,
}) => {
  const rid = await firstProjectRid(request)
  test.skip(!rid, 'backend has no projects')
  await open(page, `/project/${rid}`)
  const set = page.locator('.vue-flow__node-set').filter({ hasText: 'files' }).first()
  test.skip(!(await set.count()), 'project has no sets with files')
  await set.dblclick()
  const grid = page.locator('.set-browser')
  await expect(grid).toBeVisible()
  await expect(grid.locator('.result-card').first()).toBeVisible()
  await page.screenshot({ path: `e2e/screenshots/${label}/desk-set-1440.png` })
  await grid.locator('.result-card').first().click()
  await expect(page).toHaveURL(/browseMode=set/)
  await page.getByRole('button', { name: 'Back to set' }).click()
  await expect(page.locator('.set-browser')).toBeVisible()
  await page.getByRole('button', { name: 'Close set' }).click()
  await expect(page.locator('.vue-flow')).toBeVisible()
})
