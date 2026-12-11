import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import SetNode from '@/features/project/nodes/SetNode.vue'
import { useWorkspace } from '@/features/project/useWorkspace.js'

vi.mock('@/features/project/useWorkspace.js', () => ({ useWorkspace: vi.fn() }))

function renderSet(data, canEdit = true) {
  useWorkspace.mockReturnValue({ canEdit })
  return mount(SetNode, {
    props: { id: '#1:0', data },
    global: { stubs: { NodeShell: { template: '<div><slot /></div>' } } },
  })
}

describe('empty set hint', () => {
  it('appears on an editable, empty root set and disappears when it gains files', async () => {
    const wrapper = renderSet({ isRoot: true, count: 0 })
    expect(wrapper.text()).toContain('Empty set. Double-click to add files.')
    await wrapper.setProps({ data: { isRoot: true, count: 1 } })
    expect(wrapper.text()).not.toContain('Double-click to add files')
  })

  it.each([
    ['cruncher output', { isRoot: false, count: 0 }, true],
    ['read-only', { isRoot: true, count: 0 }, false],
    ['processed', { isRoot: true, count: 0, processed: true }, true],
    ['splitting PDF', { isRoot: true, count: 0, pdf_split: { status: 'running' } }, true],
  ])('does not suggest uploading to an empty %s set', (_, data, canEdit) => {
    expect(renderSet(data, canEdit).text()).not.toContain('Double-click to add files')
  })
})
