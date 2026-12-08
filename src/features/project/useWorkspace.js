import { inject, provide, reactive } from 'vue'

const KEY = Symbol('workspace')

// State and actions of one open desk, shared by the graph, the node panel,
// the nodes and the dialogs (provided by ProjectWorkspace). Dialogs are
// opened through these actions instead of global flags.
export function createWorkspace(deskRid) {
  const ws = reactive({
    deskRid,
    desk: null, // the desk's own node, when known
    role: null,
    selected: null, // the selected Vue Flow node
    selectedSets: [], // sets picked together (shift-click) to merge
    reloadToken: 0, // bump to reload the graph
    focusId: null, // node to fit into view after the next load
    fitRequest: null, // { id } to fit a node into view now
    dialogs: {
      crunchers: { open: false, node: null, filter: '' },
      deleteNode: { open: false, node: null },
      createSet: { open: false },
      createSource: { open: false, type: '' },
      upload: { request: 0 }, // bump to pick a file for the desk
      setUpload: { request: 0, set: null }, // bump to pick files for a set
    },
    drawerOpen: false,
  })

  const actions = {
    select(node) {
      ws.selected = node
      ws.selectedSets = []
    },
    // Shift-click: adds a set to the sets picked together, or takes it out.
    toggleSet(node) {
      if (!canEdit()) return
      const picked = ws.selectedSets.filter((n) => n.id !== node.id)
      if (picked.length === ws.selectedSets.length) {
        if (!ws.selectedSets.length && ws.selected?.type === 'set' && ws.selected.id !== node.id)
          picked.push(ws.selected)
        picked.push(node)
      }
      ws.selectedSets = picked
    },
    startMerge(node) {
      if (!canEdit()) return
      ws.selected = node
      ws.selectedSets = [node]
    },
    reload(focusId = null) {
      ws.focusId = focusId
      ws.reloadToken++
    },
    fitTo(id) {
      ws.fitRequest = { id, at: Date.now() }
    },
    openCrunchers(node, filter = '') {
      if (!canEdit()) return
      ws.selected = node
      Object.assign(ws.dialogs.crunchers, { open: true, node, filter })
    },
    askDelete(node) {
      if (!canEdit()) return
      Object.assign(ws.dialogs.deleteNode, { open: true, node })
    },
    openCreateSet() {
      if (!canEdit()) return
      ws.dialogs.createSet.open = true
    },
    openCreateSource(type) {
      if (!canEdit()) return
      Object.assign(ws.dialogs.createSource, { open: true, type })
    },
    uploadToDesk() {
      if (!canEdit()) return
      ws.dialogs.upload.request++
    },
    uploadToSet(set) {
      if (!canEdit()) return
      ws.dialogs.setUpload.set = set
      ws.dialogs.setUpload.request++
    },
  }

  function canEdit() {
    return ws.role === 'owner' || ws.role === 'editor'
  }

  // ProjectWorkspace replaces this with the function that reloads the desk's own data.
  const workspace = {
    state: ws,
    refreshDesk: () => {},
    get canEdit() {
      return canEdit()
    },
    get isOwner() {
      return ws.role === 'owner'
    },
    ...actions,
  }
  provide(KEY, workspace)
  return workspace
}

export function useWorkspace(optional = false) {
  const workspace = inject(KEY, null)
  if (!workspace && !optional) throw new Error('useWorkspace() needs a ProjectWorkspace above it')
  return workspace
}
