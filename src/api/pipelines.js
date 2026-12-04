import web from './client.js'

export const getPipelines = (...args) => web.getPipelines(...args)
export const previewPipeline = (...args) => web.previewPipeline(...args)
export const savePipeline = (...args) => web.savePipeline(...args)
export const startPipelineRun = (...args) => web.startPipelineRun(...args)
export const getPipelineRuns = (...args) => web.getPipelineRuns(...args)
export const cancelPipelineRun = (...args) => web.cancelPipelineRun(...args)
export const resumePipelineRun = (...args) => web.resumePipelineRun(...args)
