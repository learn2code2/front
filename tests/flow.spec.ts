import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { demoWorld, expected } from '../src/game/worlds.ts'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const radio = (page: Page, name: string) => page.getByRole('radio', { name, exact: true })
const mapLink = (page: Page) => page.getByRole('link', { name: 'Volver al mapa' })
const enter = (page: Page) => page.getByRole('link', { name: 'Entrar a la sala' })
const map = (page: Page) => page.getByRole('region', { name: 'Mapa de exploración' })

async function moveAndEnter(page: Page, direction: string, id: string) {
  await map(page).press(direction)
  await expect(page.getByText(`PUESTO ${id}`, { exact: true })).toBeVisible()
  await enter(page).click()
}

async function capture(page: Page, name: string) {
  if (!process.env.CAPTURAS_WEB) return
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({ path: `capturas/web-${name}.png`, fullPage: true })
  await page.emulateMedia({ reducedMotion: null })
}

async function primm(page: Page, answer: string) {
  await radio(page, answer).check()
  await button(page, 'Guardar predicción').click()
  await button(page, 'Paso a paso').click()
  await expect(page.locator('.active-line')).toBeVisible()
  await button(page, 'Ejecutar todo').click()
  await button(page, 'Ir a investigar').click()
  await button(page, 'Cofre i').click()
  await button(page, 'Cofre total').click()
  await button(page, 'Ir a modificar').click()
}

async function dragLine(page: Page, from: number, to: number) {
  const handles = page.getByRole('button', { name: 'Arrastrar línea' })
  const source = (await handles.nth(from).boundingBox())!
  const target = (await handles.nth(to).boundingBox())!
  await page.mouse.move(source.x + source.width / 2, source.y + source.height / 2)
  await page.mouse.down()
  await page.mouse.move(target.x + target.width / 2, target.y + target.height / 2, { steps: 12 })
  await page.mouse.up()
}

async function buildBridge(page: Page, values: number[], withDrag: boolean) {
  await expect(button(page, 'Comprobar')).toBeDisabled()
  for (const [index, value] of [...values].reverse().entries()) {
    const cube = button(page, `Cubo ${value}`)
    const slot = button(page, `Casilla ${index}: vacía`)
    if (withDrag && index === 0) {
      const start = (await cube.boundingBox())!
      const target = (await slot.boundingBox())!
      await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2)
      await page.mouse.down()
      await page.mouse.move(target.x + target.width / 2, target.y + target.height / 2, { steps: 14 })
      await page.mouse.up()
      await expect(button(page, `Casilla ${index}: ${value}`)).toBeVisible()
    } else {
      await expect(async () => {
        if (await cube.getAttribute('aria-pressed') !== 'true') await cube.click()
        expect(await cube.getAttribute('aria-pressed')).toBe('true')
      }).toPass({ timeout: 2500, intervals: [100] })
      await slot.click()
      await expect(button(page, `Casilla ${index}: ${value}`)).toBeVisible()
    }
  }
}

test('exploración, PRIMM, retos de código, puente y tres islas', async ({ page }) => {
  test.setTimeout(120_000) // Recorre las 9 salas con recargas completas; 60 s quedaba justo.
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Islas de la memoria' })).toBeVisible()
  await capture(page, 'mapa')
  await page.keyboard.down('d')
  await page.keyboard.down('d')
  await page.keyboard.up('d')
  await expect(page.getByText('PUESTO 1-2', { exact: true })).toBeVisible()
  await expect(page.getByRole('status')).toBeEmpty()
  await expect(enter(page)).toHaveAttribute('href', '/play/mundo-1/1-2')
  await page.keyboard.press('s')
  await expect(page.getByText('PUESTO 1-3', { exact: true })).toBeVisible()
  await expect(page.getByRole('status')).toBeEmpty()
  await map(page).press('Enter')
  await expect(page.getByRole('status')).toHaveText('Completa la teoría y el taller para abrir el faro.')
  await page.keyboard.press('s')
  await expect(page.getByRole('status')).toHaveText('Supera el faro 1-3 para cruzar.')
  await expect(page.getByText('PUESTO 1-3', { exact: true })).toBeVisible()
  await page.goto('/play/mundo-1/2-1')
  await expect(page.getByRole('heading', { name: 'Sala bloqueada' })).toBeVisible()

  await page.goto('/')
  await map(page).press('Enter')
  await expect(page).toHaveURL(/\/play\/mundo-1\/1-1$/, { timeout: 5000 })
  await button(page, 'Mover a la izquierda').click()
  await expect(page.getByText('IndexOutOfBounds')).toBeVisible()
  await button(page, 'Volver al array').click()
  await capture(page, 'sala')

  for (const { id, rooms: [theory] } of demoWorld.islands) {
    const answer = String(expected(theory.concept, theory.values))
    await primm(page, answer)
    await radio(page, '<').check()
    await button(page, 'Comprobar').click()
    await mapLink(page).click()
    await moveAndEnter(page, id === 1 ? 'ArrowRight' : 'ArrowDown', `${id}-2`)

    await primm(page, answer)
    await buildBridge(page, theory.values, id === 1)
    if (id === 1) await capture(page, 'taller')
    await button(page, 'Comprobar').click()
    const lines = page.locator('.block-list li code')
    if (id === 1) {
      await dragLine(page, 1, 0)
      await expect(lines.first()).toHaveText('let total = 0;')
      await dragLine(page, 3, 1)
    } else {
      await button(page, 'Subir línea: let total = 0;').press('Enter')
      await expect(lines.first()).toHaveText('let total = 0;')
      const moveLoop = button(page, 'Subir línea: for (let i = 0; i < datos.length; i++) {')
      await moveLoop.press('Enter')
      await expect(lines.nth(2)).toContainText('for (let i')
      await moveLoop.press('Enter')
    }
    await expect(lines).toHaveText(theory.code.split('\n').map((line) => line.trim()))
    await button(page, 'Comprobar').click()
    await radio(page, '<').check()
    await button(page, 'Comprobar').click()
    await page.getByLabel('Tu código').fill(theory.code)
    await button(page, 'Comprobar').click()
    await mapLink(page).click()
    await moveAndEnter(page, id === 1 ? 'ArrowDown' : 'ArrowRight', `${id}-3`)

    await expect(button(page, 'Cofre total')).toHaveCount(0)
    await page.getByLabel('Tu código').fill(`let total = ${answer};`)
    await button(page, 'Entregar examen').click()
    await expect(page.getByRole('alert')).toContainText('no supera todas las pruebas')
    await page.getByLabel('Tu código').fill(theory.code)
    await button(page, 'Entregar examen').click()
    if (id < demoWorld.islands.length) {
      await mapLink(page).click()
      if (id === 1) {
        await map(page).press('ArrowDown')
        await expect(page.getByText('PUESTO 2-3', { exact: true })).toBeVisible()
        await moveAndEnter(page, 'ArrowLeft', '2-1')
      } else {
        await moveAndEnter(page, 'ArrowRight', '3-1')
      }
    }
  }
  await page.getByRole('link', { name: 'Volver al mapa' }).click()
  await expect(page.getByText('Expedición completada')).toBeVisible()
  await page.reload()
  await expect(page.getByText('9/9 salas')).toBeVisible()
  expect(errors).toEqual([])
})

test('el mapa y la sala caben en móvil y se pueden usar sin teclado', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/play/mundo-1')
  await expect(page.getByRole('heading', { name: 'Islas de la memoria' })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth &&
    document.documentElement.scrollHeight <= innerHeight)).toBe(true)
  await button(page, 'Editar personaje').click()
  await button(page, 'Equipo').click()
  await radio(page, 'Vigía').check()
  const wardrobe = page.getByRole('dialog', { name: 'Vestuario' })
  expect(await wardrobe.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true)
  await button(page, 'Guardar personaje').click()
  await button(page, 'Derecha: ir a 1-2').click()
  await expect(page.getByText('PUESTO 1-2', { exact: true })).toBeVisible()
  await button(page, 'Izquierda: ir a 1-1').click()
  await enter(page).click()
  await expect(page.getByRole('heading', { name: 'La sala es la memoria', level: 1 })).toBeVisible()
  await button(page, 'Mover a la derecha').click()
  await expect(page.getByRole('img', { name: /Posición del personaje: 1/ })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)

  await primm(page, '15')
  await radio(page, '<').check()
  await button(page, 'Comprobar').click()
  await mapLink(page).click()
  await button(page, 'Derecha: ir a 1-2').click()
  await enter(page).click()
  await primm(page, '15')
  await buildBridge(page, demoWorld.islands[0].rooms[0].values, false)
  await button(page, 'Comprobar').click()
  await expect(page.locator('.block-list li')).toHaveCount(4)
})

test('el océano llena la ventana y Cayo Violeta queda por encima del HUD', async ({ page }) => {
  await page.addInitScript(({ id, rooms }) => {
    localStorage.setItem(`archipielago:v1:progress:${id}`, JSON.stringify(rooms))
  }, { id: demoWorld.id, rooms: demoWorld.islands.slice(0, 2).flatMap(({ rooms }) => rooms.map(({ id }) => id)) })
  await page.goto(`/play/${demoWorld.id}?puesto=3-1`)
  const pad = page.getByRole('group', { name: 'Moverse por el mapa' })
  for (const [width, height, scale] of [[2560, 1080, 3], [1920, 1080, 3], [1920, 1000, 2], [1280, 720, 2], [390, 844, 2], [320, 568, 2], [390, 450, 1]]) {
    await page.setViewportSize({ width, height })
    await expect(page.getByText('PUESTO 3-1', { exact: true })).toBeVisible()
    if (width > 760) await expect(pad).toBeHidden()
    else await expect(pad).toBeVisible()
    await expect.poll(() => page.evaluate(() => {
      const canvas = document.querySelector<HTMLCanvasElement>('.cartridge-raster canvas')!
      const rect = canvas.getBoundingClientRect()
      const card = document.querySelector('.station-card')!.getBoundingClientRect()
      const violet = document.querySelector('.island-3')!.getBoundingClientRect()
      const stations = [...document.querySelectorAll('[data-station^="3-"]')].every((node) => {
        const { x, y, width, height } = node.getBoundingClientRect()
        return document.elementFromPoint(x + width / 2, y + height / 2)?.closest('[data-station]') === node
      })
      const ctx = canvas.getContext('2d')!
      const painted = ctx.getImageData(0, 0, 1, 1).data[3] === 255 &&
        ctx.getImageData(canvas.width - 1, canvas.height - 1, 1, 1).data[3] === 255
      return {
        scale: rect.width / canvas.width,
        full: rect.width >= innerWidth && rect.height >= innerHeight && painted,
        violetClear: violet.bottom < card.top && stations,
        noScroll: document.documentElement.scrollWidth === innerWidth && document.documentElement.scrollHeight === innerHeight,
      }
    })).toEqual({ scale, full: true, violetClear: true, noScroll: true })
  }
  await page.setViewportSize({ width: 1024, height: 320 })
  await page.goto('/')
  await expect(pad).toBeVisible()
  await button(page, 'Derecha: ir a 1-2').click()
  await expect(page.getByText('PUESTO 1-2', { exact: true })).toBeVisible()
})

test('los márgenes del mar parecen una carta náutica', async ({ page }) => {
  await page.setViewportSize({ width: 2560, height: 1080 })
  await page.goto('/play/mundo-1?puesto=1-2')
  await expect(page.getByText('PUESTO 1-2', { exact: true })).toBeVisible()
  expect(await page.evaluate(() => {
    const canvas = document.querySelector<HTMLCanvasElement>('.cartridge-raster canvas')!
    const overlay = document.querySelector<HTMLElement>('.cartridge-markers')!
    const scale = Number(overlay.style.getPropertyValue('--map-scale')) || 1
    const [shiftX, shiftY] = overlay.style.transform.match(/-?[\d.]+/g)!.map(Number)
    const ctx = canvas.getContext('2d')!
    // El lienzo guarda píxeles lógicos; la escala entera la aplica el CSS.
    const at = (x: number, y: number) => Array.from(ctx.getImageData(Math.round(shiftX / scale + x), Math.round(shiftY / scale + y), 1, 1).data.slice(0, 3))
    return { north: at(-92, 78), rose: at(-92, 92), islet: at(-58, 238), rock: at(691, 267) }
  })).toEqual({ north: [220, 183, 134], rose: [242, 224, 180], islet: [143, 98, 82], rock: [64, 119, 128] })
})

test('el mapa conserva la siguiente pulsación y enfoca el puesto al llegar', async ({ page }) => {
  await page.goto('/')
  await page.locator('[data-station="1-1"]').press('ArrowRight')
  await page.keyboard.press('ArrowDown')
  await expect(page.locator('[data-station="1-3"]')).toBeFocused()
  await expect(page.locator('[aria-live="polite"][aria-atomic]')).toContainText('Puesto 1-3')

  await page.goto('/')
  await map(page).press('ArrowRight')
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(/\/play\/mundo-1\/1-2$/)
})

test('el mapa se anima, el iris conserva el historial y el sonido es opcional', async ({ page }) => {
  await page.goto('/play/mundo-1?puesto=1-2')
  const raster = page.locator('.cartridge-raster canvas')
  const pixels = () => raster.evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL())
  const first = await pixels()
  await expect.poll(pixels).not.toBe(first)

  const sound = button(page, 'Sonido')
  await expect(sound).toHaveAttribute('aria-pressed', 'false')
  await sound.click()
  await page.reload()
  await expect(sound).toHaveAttribute('aria-pressed', 'true')

  await page.evaluate(() => { document.body.dataset.irisTest = 'same-document' })
  await enter(page).click()
  await expect(page.locator('.game-shell')).toHaveAttribute('data-iris', 'closing')
  await expect(page.getByRole('heading', { name: 'El taller de código', level: 1 })).toBeFocused()
  expect(await page.locator('body').getAttribute('data-iris-test')).toBe('same-document')
  await page.goBack()
  await expect(page.getByText('PUESTO 1-2', { exact: true })).toBeVisible()
  await expect(map(page)).toBeFocused()
  await page.goForward()
  await expect(page.getByRole('heading', { name: 'El taller de código', level: 1 })).toBeVisible()
  await expect(page.locator('.game-frame')).not.toHaveAttribute('inert')

  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/play/mundo-1?puesto=1-2')
  await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
  const still = await pixels()
  await page.evaluate(() => new Promise<void>((resolve) => setTimeout(resolve, 220)))
  expect(await pixels()).toBe(still)
  await map(page).press('Enter')
  await expect(page.getByRole('heading', { name: 'El taller de código', level: 1 })).toBeFocused()
  await expect(page.locator('[data-iris]')).toHaveCount(0)
})

test('vestuario, nombre de usuario, vista animada y persistencia', async ({ page }) => {
  await page.goto('/')
  await expect(page).toHaveTitle(/Code2Escape/)
  await button(page, 'Editar personaje').click()
  const dialog = page.getByRole('dialog', { name: 'Vestuario' })
  const preview = dialog.getByRole('img', { name: /^Vista previa:/ })
  const username = dialog.getByRole('textbox', { name: /Nombre de usuario/ })
  await username.fill('X')
  await button(page, 'Guardar personaje').click()
  await expect(username).toHaveAttribute('aria-invalid', 'true')
  await expect(dialog.getByText('Usa entre 2 y 20 caracteres.')).toBeVisible()
  await username.fill('  Nébula_7  ')
  const initial = await preview.getAttribute('aria-label')
  await button(page, 'Al azar').click()
  await expect(preview).not.toHaveAttribute('aria-label', initial!)
  await expect(username).toHaveValue('  Nébula_7  ')
  await radio(page, 'Ébano').check()
  await radio(page, 'Melena').check()
  await radio(page, 'Ceniza').check()
  await button(page, 'Equipo').click()
  await radio(page, 'Órbita').check()
  await radio(page, 'Gafas').check()
  await expect(preview).toHaveAttribute('aria-label', 'Vista previa: Nébula_7 · Órbita · Ébano · Melena · Ceniza · Gafas')
  const pixels = await preview.evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL())
  await button(page, 'Girar a la derecha').click()
  await expect(dialog.getByText('Derecha', { exact: true })).toBeVisible()
  await expect.poll(() => preview.evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL())).not.toBe(pixels)
  const facingRight = await preview.evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL())
  await button(page, 'Caminata').click()
  await expect(button(page, 'Caminata')).toHaveAttribute('aria-pressed', 'true')
  await expect.poll(() => preview.evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL())).not.toBe(facingRight)
  await button(page, 'Caminata').click()
  await button(page, 'Girar a la izquierda').click()
  await capture(page, 'vestuario')
  await button(page, 'Guardar personaje').click()
  await expect(dialog).not.toBeVisible()
  await expect(button(page, 'Editar personaje')).toContainText('Nébula_7')
  await enter(page).click()
  await expect(button(page, 'Editar personaje')).toContainText('Nébula_7')
  await page.reload()
  await expect(button(page, 'Editar personaje')).toHaveAccessibleDescription('Nébula_7')
  await button(page, 'Editar personaje').click()
  await expect(username).toHaveValue('Nébula_7')
  await expect(radio(page, 'Ébano')).toBeChecked()
  await expect(radio(page, 'Melena')).toBeChecked()
  await expect(radio(page, 'Ceniza')).toBeChecked()
  await button(page, 'Equipo').click()
  await expect(radio(page, 'Órbita')).toBeChecked()
  await expect(radio(page, 'Gafas')).toBeChecked()
  await radio(page, 'Rescate').check()
  await username.fill('Otro nombre')
  await page.keyboard.press('Escape')
  await button(page, 'Editar personaje').click()
  await button(page, 'Equipo').click()
  await expect(radio(page, 'Órbita')).toBeChecked()
  await expect(username).toHaveValue('Nébula_7')
})

test('la sala llena la pantalla, vincula código con memoria y prueba en vivo', async ({ page }) => {
  for (const [width, height] of [[1440, 1050], [1280, 720]] as const) {
    await page.setViewportSize({ width, height })
    await page.goto('/play/mundo-1/1-1')
    expect(await page.evaluate(() => ({
      noHeader: !document.querySelector('.site-header'),
      topbar: Math.round(document.querySelector('.room-topbar')!.getBoundingClientRect().height),
      noScroll: document.documentElement.scrollWidth === innerWidth && document.documentElement.scrollHeight === innerHeight,
    }))).toEqual({ noHeader: true, topbar: 48, noScroll: true })
  }

  await page.locator('[data-tok="total"]').first().hover()
  await expect(button(page, 'Cofre total')).toHaveClass(/\blit\b/)
  await button(page, 'Cofre i').hover()
  await expect(page.locator('[data-tok="i"]').first()).toHaveClass(/\blit\b/)

  await page.keyboard.press('2')
  await page.keyboard.press('Enter')
  await expect(page.getByText('Observa la ejecución')).toBeVisible()
  for (let n = 0; n < 4; n++) await page.keyboard.press('Space')
  await expect(button(page, 'Cofre total')).toContainText('3')

  await button(page, 'Ejecutar todo').click()
  await button(page, 'Ir a investigar').click()
  await button(page, 'Cofre i').click()
  await button(page, 'Cofre total').click()
  await button(page, 'Ir a modificar').click()

  await radio(page, '<=').check()
  await button(page, 'Probar en la sala').click()
  await expect(page.getByText('IndexOutOfBounds')).toBeVisible()
  await button(page, 'Volver al array').click()

  await radio(page, '<').check()
  await button(page, 'Probar en la sala').click()
  await expect(page.getByText('Probando en la sala: resultado total = 15.')).toBeVisible()
})

