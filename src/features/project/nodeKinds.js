// Telling Vue Flow nodes apart when they are opened.

const lower = (v) => String(v || '').toLowerCase()
const IMAGE_EXTENSIONS = ['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'tif', 'tiff', 'heic', 'heif']
const NOT_FILES = new Set([
  'project',
  'set',
  'search-set',
  'search',
  'roi-set',
  'process',
  'setprocess',
  'filter',
  'nextcloud',
  'dspace7',
])

export function isSetLike(node) {
  return (
    lower(node?.data?.['@type']) === 'set' ||
    ['set', 'search-set'].includes(lower(node?.type)) ||
    ['set', 'roi-set'].includes(lower(node?.data?.type))
  )
}

export function isFileLike(node) {
  return lower(node?.data?.['@type']) === 'file'
}

function hasImageName(extension, label) {
  return (
    IMAGE_EXTENSIONS.includes(lower(extension)) ||
    IMAGE_EXTENSIONS.some((ext) => lower(label).endsWith(`.${ext}`))
  )
}

export function isImageLike(node) {
  return (
    isFileLike(node) &&
    (lower(node?.type) === 'image' ||
      lower(node?.data?.type) === 'image' ||
      hasImageName(node?.data?.extension, node?.data?.label))
  )
}

// A node that opens in the file viewer.
export function opensAsFile(node) {
  const d = node?.data || {}
  const type = lower(d.type)
  const isFile =
    lower(d['@type']) === 'file' ||
    lower(d._type) === 'file' ||
    type === 'file' ||
    (type && !NOT_FILES.has(type))
  return isFile && lower(node?.type) !== 'zip' && type !== 'zip'
}

function isRoiSource(node) {
  return isSetLike(node) || (isImageLike(node) && !node.data._file_removed)
}

// The API path starts at the ROI set itself, then lists its ancestors.
export function roiSourceFromPath(path, roiRid) {
  return (
    (path || [])
      .map((data) => ({ id: data['@rid'], data }))
      .find((node) => node.id && node.id !== roiRid && isRoiSource(node)) || null
  )
}

// Stop at the nearest image or set: ancestors of an input set are not its members.
export function roiSourceNode(roiNode, incomers) {
  const queue = [...(incomers(roiNode) || [])]
  const seen = new Set([roiNode?.id])
  while (queue.length) {
    const current = queue.shift()
    if (!current || seen.has(current.id)) continue
    seen.add(current.id)
    if (isRoiSource(current)) return current
    queue.push(...(incomers(current) || []).filter((p) => p && !seen.has(p.id)))
  }
  return null
}

// Every node above (`incomers`) or below (`outgoers`) a node.
export function relatives(node, next) {
  const found = new Map()
  const queue = [...(next(node) || [])]
  while (queue.length) {
    const current = queue.shift()
    if (!current || found.has(current.id)) continue
    found.set(current.id, current)
    queue.push(...(next(current) || []))
  }
  return [...found.values()]
}
