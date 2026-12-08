import { afterEach, describe, expect, it, vi } from 'vitest'
import axios from 'axios'
import web, { onAuthError } from '@/api/client.js'

// The response interceptor client.js installs on the shared Axios instance.
const rejected = axios.interceptors.response.handlers.at(-1).rejected
const fail = (status) => rejected({ response: { status, data: {} } })

describe('api client', () => {
  afterEach(() => {
    onAuthError(null)
    vi.restoreAllMocks()
  })

  it('reports 401 and 302 responses to the auth handler', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const handler = vi.fn()
    onAuthError(handler)
    await expect(fail(401)).rejects.toMatchObject({ status: 401 })
    await expect(fail(302)).rejects.toMatchObject({ status: 302 })
    await expect(fail(500)).rejects.toMatchObject({ status: 500 })
    expect(handler.mock.calls).toEqual([[401], [302]])
  })

  it('turns a missing response into status 0', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    await expect(rejected({ request: {} })).rejects.toMatchObject({ status: 0 })
  })

  it('can retry a split without a prior upload', async () => {
    const post = vi.spyOn(axios, 'post').mockResolvedValue({ data: { queued: 1 } })
    await expect(web.retryPdfIntake('#12:4')).resolves.toEqual({ queued: 1 })
    expect(post).toHaveBeenCalledWith('/api/sets/12:4/pdf-intake/retry')
  })

  it.each([false, true])('sends the PDF chunk first (initial request fails: %s)', async (fails) => {
    const files = ['notes.txt', 'data.csv', 'report.PDF'].map((name) => new File(['x'], name))
    let finishFirst
    const first = new Promise((resolve, reject) => {
      finishFirst = fails
        ? () => reject(new Error('Upload failed'))
        : () => resolve({ data: { id: 'pdf' } })
    })
    const post = vi
      .spyOn(axios, 'post')
      .mockReturnValueOnce(first)
      .mockImplementation(async (_url, form) => ({ data: { id: form.get('file').name } }))
    const onProgress = vi.fn()
    const result = web.uploadFiles(files, '#10:1', '#12:4', { chunkSize: 1, onProgress })
    expect(post.mock.calls.map(([, form]) => form.get('file').name)).toEqual(['report.PDF'])
    finishFirst()
    expect(await result).toEqual({
      uploaded: [...(fails ? [] : [{ id: 'pdf' }]), { id: 'notes.txt' }, { id: 'data.csv' }],
      failed: fails ? [{ filename: 'report.PDF', error: 'Upload failed' }] : [],
    })
    expect(onProgress.mock.calls.flat()).toEqual(
      [1, 2, 3].map((completed) => ({ completed, total: 3 })),
    )
  })
})
