<script setup>
import { computed, onMounted, onUnmounted, ref } from 'vue'
import {
  cancelPipelineRun,
  getPipelineRuns,
  getPipelines,
  previewPipeline,
  resumePipelineRun,
  savePipeline,
  startPipelineRun,
} from '@/api/pipelines.js'
import { getSetFiles } from '@/api/projects.js'
import { session } from '@/stores/session.js'
import ErrorAlert from '@/ui/ErrorAlert.vue'
import { useWorkspace } from '../useWorkspace.js'

const workspace = useWorkspace()
const dialog = workspace.state.dialogs.pipelines
const project = workspace.state.deskRid
const process = dialog.mode === 'convert' ? dialog.node?.data?.process_rid || dialog.node?.id : null
const mode = ref(dialog.mode)
const definitions = ref([])
const runs = ref([])
const error = ref(null)
const loading = ref(false)
const busy = ref(false)
const name = ref('')
const editing = ref(null)
const shared = ref(false)
const groups = ref('')
const users = ref('')
const steps = ref([])
const replacement = ref(null)
const selected = ref(null)
const files = ref([])
const inputs = ref([])
let refreshing = false

const title = computed(
  () =>
    ({
      convert: 'Convert to pipeline',
      manage: 'Saved pipelines',
      run: 'Run pipeline',
      runs: 'Pipeline runs',
    })[mode.value],
)
const captions = computed(() => new Map(definitions.value.map(({ id, name }) => [id, name])))
const splitList = (value) =>
  value
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)

async function loadDefinitions() {
  const saved = await getPipelines()
  if (!saved) throw new Error('Pipelines are disabled on this server.')
  definitions.value = saved
}

async function loadInputs(node) {
  if (node.type !== 'set') return [{ title: node.data.label || node.id, value: node.id }]
  const data = await getSetFiles(node.id, 0, 10000, { group: 'origin', order: 'flat' })
  if (data.file_count > data.files.length)
    throw new Error('This set exceeds the pipeline input limit.')
  return data.files
    .filter((file) => !file._file_removed)
    .map((file) => ({ title: file.label || file['@rid'], value: file['@rid'] }))
}

async function refreshRuns() {
  if (refreshing) return
  refreshing = true
  try {
    const refreshed = await getPipelineRuns(project)
    if (!dialog.open || workspace.state.deskRid !== project) return
    runs.value = refreshed
  } catch (reason) {
    error.value = reason
  } finally {
    refreshing = false
  }
}

function edit(definition) {
  editing.value = definition
  name.value = definition.name
  shared.value = definition.shared
  groups.value = (definition.audience?.groups || []).join(', ')
  users.value = (definition.audience?.users || []).join(', ')
}

async function save() {
  busy.value = true
  error.value = null
  try {
    const payload = {
      name: name.value,
      ...(process ? { process } : {}),
      ...(shared.value
        ? { audience: { groups: splitList(groups.value), users: splitList(users.value) } }
        : {}),
    }
    await savePipeline(payload, (process ? replacement.value : editing.value?.id) || undefined)
    if (process) dialog.open = false
    else {
      await loadDefinitions()
      editing.value = null
    }
  } catch (reason) {
    error.value = reason
  } finally {
    busy.value = false
  }
}

function chooseReplacement(id) {
  const definition = definitions.value.find((item) => item.id === id)
  if (definition) edit(definition)
  else {
    editing.value = null
    name.value = ''
    shared.value = false
    groups.value = ''
    users.value = ''
  }
}

async function showRuns() {
  error.value = null
  mode.value = 'runs'
  await refreshRuns()
}

async function startRun() {
  busy.value = true
  error.value = null
  try {
    const started = await startPipelineRun(selected.value, project, inputs.value)
    runs.value.unshift(started)
    await showRuns()
  } catch (reason) {
    error.value = reason
  } finally {
    busy.value = false
  }
}

async function action(run, call) {
  busy.value = true
  error.value = null
  try {
    await call(run.id)
    await refreshRuns()
  } catch (reason) {
    error.value = reason
  } finally {
    busy.value = false
  }
}

onMounted(async () => {
  loading.value = true
  try {
    await loadDefinitions()
    if (process) steps.value = (await previewPipeline(process)).steps
    if (mode.value === 'run') {
      files.value = await loadInputs(dialog.node)
      if (files.value.length === 1) inputs.value = [files.value[0].value]
    }
    if (mode.value === 'runs') await refreshRuns()
  } catch (reason) {
    error.value = reason
  } finally {
    loading.value = false
  }
})

const refreshTimer = setInterval(() => {
  if (
    mode.value === 'runs' &&
    runs.value.some(({ status }) => ['running', 'draining'].includes(status))
  )
    refreshRuns()
}, 2500)
onUnmounted(() => clearInterval(refreshTimer))
</script>

<template>
  <v-dialog v-model="dialog.open" max-width="820" scrollable>
    <v-card rounded="lg">
      <v-card-title>{{ title }}</v-card-title>
      <v-progress-linear v-if="loading" indeterminate />
      <v-card-text>
        <ErrorAlert :error="error" title="Pipeline action failed" class="mb-3" />
        <template v-if="mode === 'convert' && steps.length">
          <p>These steps will run in order, from the selected cruncher to the end of the chain.</p>
          <ol class="ms-5 mb-4">
            <li v-for="(step, index) in steps" :key="index">
              {{ step.serviceId }} · {{ step.taskId }}
              <pre v-if="Object.keys(step.params || {}).length">{{
                JSON.stringify(step.params, null, 2)
              }}</pre>
            </li>
          </ol>
          <v-select
            v-model="replacement"
            :items="definitions.filter(({ editable }) => editable)"
            item-title="name"
            item-value="id"
            label="Replace a saved pipeline (optional)"
            clearable
            @update:model-value="chooseReplacement"
          />
        </template>
        <template v-if="mode === 'manage'">
          <p v-if="!loading && !definitions.length">
            Convert a cruncher chain in the project graph to save your first pipeline.
          </p>
          <v-list v-else>
            <v-list-item
              v-for="definition in definitions"
              :key="definition.id"
              :title="definition.name"
              :subtitle="definition.shared ? 'Shared' : 'Personal'"
            >
              <template #append>
                <v-btn v-if="definition.editable" variant="text" @click="edit(definition)"
                  >Edit</v-btn
                >
              </template>
            </v-list-item>
          </v-list>
        </template>
        <form
          v-if="(mode === 'convert' && steps.length) || (mode === 'manage' && editing)"
          @submit.prevent="save"
        >
          <v-text-field v-model="name" label="Pipeline name" maxlength="120" required />
          <v-checkbox
            v-if="session.isAdmin && mode === 'convert' && !replacement"
            v-model="shared"
            label="Share as an administrator"
          />
          <template v-if="shared">
            <v-text-field v-model="groups" label="Service group IDs (comma-separated)" />
            <v-text-field v-model="users" label="User IDs (comma-separated)" />
          </template>
          <v-btn type="submit" color="primary" :loading="busy" :disabled="!name.trim()"
            >Save pipeline</v-btn
          >
        </form>
        <form v-if="mode === 'run'" @submit.prevent="startRun">
          <v-select
            v-model="selected"
            :items="definitions"
            item-title="name"
            item-value="id"
            label="Saved pipeline"
          />
          <v-autocomplete
            v-model="inputs"
            :items="files"
            label="Input files in run order"
            multiple
            chips
          />
          <v-btn
            v-if="files.length > 1"
            variant="text"
            @click="inputs = files.map(({ value }) => value)"
            >Select all in set order</v-btn
          >
          <v-btn
            type="submit"
            color="primary"
            :loading="busy"
            :disabled="!selected || !inputs.length"
            >Start run</v-btn
          >
        </form>
        <template v-if="mode === 'runs'">
          <p v-if="!runs.length">No pipeline runs in this project.</p>
          <v-list v-else>
            <v-list-item
              v-for="run in runs"
              :key="run.id"
              :title="captions.get(run.definitionId) || 'Pipeline'"
            >
              <template #subtitle>
                {{ run.status }} · {{ run.inputIndex }} / {{ run.sourceRids.length }} inputs
                completed
              </template>
              <p v-if="run.steps[run.stepIndex] && run.status !== 'complete'">
                Input {{ run.inputIndex + 1 }} · Step {{ run.stepIndex + 1 }}:
                {{ run.steps[run.stepIndex].taskId }}
              </p>
              <p v-if="run.error" role="alert">{{ run.error }}</p>
              <template #append>
                <v-btn
                  v-if="run.status === 'running'"
                  variant="text"
                  :disabled="busy"
                  @click="action(run, cancelPipelineRun)"
                  >Cancel run</v-btn
                >
                <v-btn
                  v-if="['cancelled', 'failed'].includes(run.status)"
                  variant="text"
                  :disabled="busy"
                  @click="action(run, resumePipelineRun)"
                  >Resume</v-btn
                >
              </template>
            </v-list-item>
          </v-list>
          <v-btn variant="text" @click="refreshRuns">Refresh runs</v-btn>
        </template>
      </v-card-text>
      <v-card-actions>
        <v-btn v-if="mode !== 'runs'" variant="text" @click="showRuns">Pipeline runs</v-btn>
        <v-btn v-else variant="text" @click="mode = 'manage'">Saved pipelines</v-btn>
        <v-spacer />
        <v-btn variant="text" @click="dialog.open = false">Close</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>
