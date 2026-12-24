import type { PictureDetailsDto } from '@pixel-canvas/shared'
import { afterEach, expect, it, vi } from 'vitest'
import { createApp } from 'vue'
import SettingsDialog from '../src/draw/SettingsDialog.vue'
import { button, serve, settle } from './mount'

afterEach(() => vi.unstubAllGlobals())

it('keeps what was typed while another part of the settings is changed', async () => {
  const picture: PictureDetailsDto = {
    id: 'one',
    name: 'Old name',
    owner: 'ana',
    access: 'invited',
    width: 16,
    height: 16,
    rev: 0,
    createdAt: '',
    updatedAt: '',
    canDraw: true,
    members: [],
  }
  serve((path, { method, body }) => {
    if (path.includes('/members/')) picture.members!.push('ben')
    else if (method === 'PATCH') Object.assign(picture, JSON.parse(body as string))
    return { body: { ...picture } }
  })
  document.body.innerHTML = '<div id="app"></div>'
  createApp(SettingsDialog, { id: 'one' }).mount('#app')
  await settle()
  const [name, person, width] = [...document.querySelectorAll<HTMLInputElement>('input:not([type=radio])')]
  const type = (input: HTMLInputElement, text: string) => {
    input.value = text
    input.dispatchEvent(new Event('input'))
  }
  expect(name!.value).toBe('Old name')
  type(name!, 'New name')
  type(width!, '20')
  type(person!, 'ben')
  person!.form!.dispatchEvent(new Event('submit', { cancelable: true }))
  await settle()
  expect(document.body.textContent).toContain('ben is invited')
  expect([name!.value, width!.value]).toEqual(['New name', '20'])

  button('Save name and rule').form!.dispatchEvent(new Event('submit', { cancelable: true }))
  await settle()
  expect([picture.name, picture.width]).toEqual(['New name', 16])
  expect([name!.value, width!.value]).toEqual(['New name', '20'])
})
