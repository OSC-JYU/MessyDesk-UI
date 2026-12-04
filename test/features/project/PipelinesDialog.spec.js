import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import { getSetFiles } from '@/api/projects.js'
import {
  getPipelineRuns,
  getPipelines,
  previewPipeline,
  resumePipelineRun,
  savePipeline,
  startPipelineRun,
} from '@/api/pipelines.js'
import PipelinesDialog from '@/features/project/dialogs/PipelinesDialog.vue'
import { createWorkspace } from '@/features/project/useWorkspace.js'

vi.mock('@/api/projects.js', () => ({ getSetFiles: vi.fn() }))
vi.mock('@/api/pipelines.js', () => ({
  cancelPipelineRun: vi.fn(),
  getPipelineRuns: vi.fn(),
  getPipelines: vi.fn(),
  previewPipeline: vi.fn(),
  resumePipelineRun: vi.fn(),
  savePipeline: vi.fn(),
  startPipelineRun: vi.fn(),
}))

let wrapper
const definition = { id: 'pdf', name: 'PDF to image PDF', editable: true, shared: false }
const failed = {
  id: 'run',
  definitionId: 'pdf',
  sourceRids: ['#6:1', '#6:2'],
  stepIndex: 0,
  steps: [{ taskId: 'render' }],
  inputIndex: 1,
  status: 'failed',
  error: 'Page could not be rendered',
}

function open(mode, node) {
  wrapper = mount(
    defineComponent({
      setup() {
        createWorkspace('#2:1').openPipelines(mode, node)
        return () => h(PipelinesDialog)
      },
    }),
    { global: { stubs: { VDialog: { template: '<div><slot /></div>' } } } },
  )
  return flushPromises()
}

beforeEach(() => {
  vi.resetAllMocks()
  getPipelines.mockResolvedValue([definition])
  getPipelineRuns.mockResolvedValue([])
})
afterEach(() => wrapper?.unmount())

it('previews the complete chain and saves against the selected process', async () => {
  previewPipeline.mockResolvedValue({
    steps: [
      { serviceId: 'pypdf', taskId: 'split' },
      { serviceId: 'poppler', taskId: 'render' },
    ],
  })
  await open('convert', { id: '#5:2', data: { process_rid: '#5:1' } })
  expect(previewPipeline).toHaveBeenCalledWith('#5:1')
  expect(wrapper.text()).toContain('poppler · render')
  await wrapper.get('form input').setValue('PDF preview')
  await wrapper.get('form').trigger('submit')
  expect(savePipeline).toHaveBeenCalledWith({ name: 'PDF preview', process: '#5:1' }, undefined)
})

it('starts on files in set order and shows a failed step with Resume', async () => {
  getSetFiles.mockResolvedValue({
    file_count: 2,
    files: [
      { '@rid': '#6:2', label: 'Second' },
      { '@rid': '#6:1', label: 'First' },
    ],
  })
  startPipelineRun.mockResolvedValue(failed)
  getPipelineRuns.mockResolvedValue([failed])
  await open('run', { id: '#4:1', type: 'set' })
  wrapper.getComponent({ name: 'VSelect' }).vm.$emit('update:modelValue', 'pdf')
  await wrapper
    .findAll('button')
    .find((button) => button.text() === 'Select all in set order')
    .trigger('click')
  await wrapper.get('form').trigger('submit')
  await flushPromises()
  expect(startPipelineRun).toHaveBeenCalledWith('pdf', '#2:1', ['#6:2', '#6:1'])
  expect(wrapper.text()).toContain('Page could not be rendered')
  await wrapper
    .findAll('button')
    .find((button) => button.text() === 'Resume')
    .trigger('click')
  expect(resumePipelineRun).toHaveBeenCalledWith('run')
})
