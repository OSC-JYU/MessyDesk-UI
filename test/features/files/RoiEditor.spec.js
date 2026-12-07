import { flushPromises, mount } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
import { copyImageROIs } from '@/api/files.js'
import RoiEditor from '@/features/files/roi/RoiEditor.vue'

vi.mock('@/api/files.js', () => ({
  getImageROIs: vi.fn(async () => ({
    crop: { type: 'rect', label: 'Crop', left: 10, top: 5, width: 80, height: 90 },
  })),
  copyImageROIs: vi.fn(async () => ({ copied: 3, skipped: 2 })),
  deleteImageROI: vi.fn(),
  saveImageROIs: vi.fn(),
  updateImageROI: vi.fn(),
}))

it('copies the current image layout to even pages and reports skipped images', async () => {
  const wrapper = mount(RoiEditor, {
    props: {
      file: { '@rid': '#3:2', path: 'test/image.png' },
      target: '#5:1',
      canCopy: true,
    },
    global: {
      stubs: {
        VMenu: { template: '<slot name="activator" :props="{}" /><slot />' },
        VSwitch: true,
      },
    },
  })
  await flushPromises()
  const even = wrapper.findAll('.v-list-item').find((item) => item.text() === 'Even pages')
  await even.trigger('click')
  await flushPromises()

  expect(copyImageROIs).toHaveBeenCalledWith('#3:2', '#5:1', 'even')
  expect(wrapper.get('[role="status"]').text()).toContain('Images copied to: 3')
  expect(wrapper.get('[role="status"]').text()).toContain('Skipped (already have regions): 2')
  wrapper.unmount()
})
