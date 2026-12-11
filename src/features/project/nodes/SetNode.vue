<script setup>
// Vue Flow passes more props (id, label, position, …) than a node uses;
// they must not fall through onto the frame.
defineOptions({ inheritAttrs: false })
import { computed, ref } from 'vue'
import { retryPdfIntake } from '@/api/files.js'
import ErrorAlert from '@/ui/ErrorAlert.vue'
import NodeShell from './NodeShell.vue'
import ThumbnailImage from '@/ui/ThumbnailImage.vue'
import { useWorkspace } from '../useWorkspace.js'

// A set of files: file count, a preview grid (thumbnails, PDF icons or text
// samples), and the cruncher once it has files and is not being filled.
const props = defineProps({
  id: { type: String, required: true },
  data: { type: Object, required: true },
})

const workspace = useWorkspace()
const split = computed(() => props.data.pdf_split)
const splitting = computed(() => ['running', 'waiting'].includes(split.value?.status))
const running = computed(() => props.data.status === 'running' || splitting.value)
const retrying = ref(false)
const retryError = ref(null)
const count = computed(() => Number(props.data.count || 0))
const label = computed(
  () => `${props.data.label || 'Set'} (${count.value ? `${count.value} files` : 'empty'})`,
)

async function retry() {
  retryError.value = null
  retrying.value = true
  try {
    await retryPdfIntake(props.id)
  } catch (error) {
    retryError.value = error
  } finally {
    retrying.value = false
  }
}
</script>

<template>
  <NodeShell
    :label="label"
    kind="set"
    :icon="running ? 'mdi-run' : 'mdi-folder-outline'"
    :crunchable="count > 0 && !running"
    wide
  >
    <div v-if="splitting" class="mb-3" role="status">
      <p>{{ split.status === 'waiting' ? 'Waiting for PDF splitter…' : 'Splitting PDFs…' }}</p>
      <v-progress-linear
        :indeterminate="!split.total"
        :model-value="split.total ? (split.saved / split.total) * 100 : 0"
        color="primary"
        rounded
        aria-label="PDF splitting progress"
      />
      <p v-if="split.total">{{ split.saved }} / {{ split.total }} pages</p>
    </div>
    <v-alert
      v-if="split?.errors?.length"
      type="error"
      variant="tonal"
      density="compact"
      class="mb-3"
    >
      <div v-for="(error, index) in split.errors" :key="index">{{ error }}</div>
      <v-btn
        v-if="split.retryable && !splitting"
        :loading="retrying"
        size="small"
        variant="text"
        @click.stop="retry"
        >Retry split</v-btn
      >
      <ErrorAlert :error="retryError" title="Could not retry PDF splitting" />
    </v-alert>
    <div v-if="data.paths?.length" class="set-node__grid">
      <template v-for="(path, index) in data.paths" :key="`${index}-${path}`">
        <v-icon
          v-if="path === '__pdf_icon__'"
          icon="mdi-file-pdf-box"
          size="46"
          color="error"
          aria-hidden="true"
        />
        <ThumbnailImage v-else :src="path" compact />
      </template>
    </div>
    <div v-else-if="data.text_samples?.length" class="set-node__samples">
      <div v-for="(sample, index) in data.text_samples" :key="index" class="set-node__sample">
        <strong v-if="sample.label">{{ sample.label }}</strong>
        <p>{{ sample.text }}</p>
      </div>
    </div>
    <v-icon
      v-else-if="count"
      icon="mdi-text-box-multiple-outline"
      size="55"
      class="ma-4"
      aria-hidden="true"
    />
    <p
      v-else-if="data.isRoot && workspace.canEdit && !data.processed && !running"
      class="set-node__empty"
    >
      Empty set. Double-click to add files.
    </p>
    <pre v-if="data.description" class="mt-2">{{ data.description }}</pre>
  </NodeShell>
</template>

<style scoped>
.set-node__grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: var(--md-space-2);
  align-items: center;
  justify-items: center;
}

.set-node__samples {
  display: flex;
  flex-direction: column;
  gap: var(--md-space-2);
}

.set-node__sample {
  max-height: calc(var(--md-space-7) * 3);
  overflow: hidden;
  padding: var(--md-space-2);
  border: 1px solid var(--md-color-border);
  border-radius: var(--md-radius-md);
  background: var(--md-color-bg);
}

.set-node__sample p {
  margin: var(--md-space-1) 0 0;
  white-space: pre-wrap;
}

.set-node__empty {
  margin: 0;
  color: var(--md-color-text-muted);
}
</style>
