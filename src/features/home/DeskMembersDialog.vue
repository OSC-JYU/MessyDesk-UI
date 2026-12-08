<script setup>
import { reactive, watch } from 'vue'
import {
  addProjectMember,
  getProjectMembers,
  removeProjectMember,
  setProjectMemberRole,
} from '@/api/projects.js'
import { session } from '@/stores/session.js'
import ErrorAlert from '@/ui/ErrorAlert.vue'

const open = defineModel({ type: Boolean, default: false })
const props = defineProps({ desk: { type: Object, default: null } })

const roles = [
  { title: 'Owner', value: 'owner' },
  { title: 'Editor', value: 'editor' },
  { title: 'Viewer', value: 'viewer' },
  { title: 'Coder', value: 'coder' },
]
const state = reactive({
  members: [],
  email: '',
  role: 'viewer',
  loading: false,
  busy: '',
  error: null,
})

async function load() {
  if (!props.desk?.rid) return
  state.loading = true
  state.error = null
  try {
    state.members = await getProjectMembers(props.desk.rid)
  } catch (error) {
    state.error = error
  } finally {
    state.loading = false
  }
}

watch(
  () => [open.value, props.desk?.rid],
  ([isOpen]) => {
    if (isOpen) {
      state.email = ''
      state.role = 'viewer'
      load()
    }
  },
)

async function addMember() {
  state.busy = 'add'
  state.error = null
  try {
    state.members = await addProjectMember(props.desk.rid, state.email.trim(), state.role)
    state.email = ''
  } catch (error) {
    state.error = error
  } finally {
    state.busy = ''
  }
}

async function changeRole(member, role) {
  if (role === member.role) return
  state.busy = member.rid
  state.error = null
  try {
    state.members = await setProjectMemberRole(props.desk.rid, member.rid, role)
    if (member.rid === session.user?.rid && role !== 'owner') open.value = false
  } catch (error) {
    state.error = error
  } finally {
    state.busy = ''
  }
}

async function removeMember(member) {
  state.busy = member.rid
  state.error = null
  try {
    state.members = await removeProjectMember(props.desk.rid, member.rid)
    if (member.rid === session.user?.rid) open.value = false
  } catch (error) {
    state.error = error
  } finally {
    state.busy = ''
  }
}
</script>

<template>
  <v-dialog v-model="open" max-width="640">
    <v-card rounded="lg">
      <v-card-title>Share {{ desk?.name || 'desk' }}</v-card-title>
      <v-card-text>
        <p class="text-body-2 mb-4">
          Share with an existing MessyDesk user by email. Owners can manage members; editors can
          change desk content; viewers can open and download files.
        </p>
        <v-alert type="info" variant="tonal" density="compact" class="mb-4">
          Coder accounts currently have viewer access. Coding tools will be added later.
        </v-alert>
        <ErrorAlert :error="state.error" title="Could not update desk members" class="mb-4" />
        <v-progress-linear v-if="state.loading" indeterminate class="mb-4" />
        <v-list v-else lines="two" class="mb-4">
          <v-list-item v-for="member in state.members" :key="member.rid">
            <v-list-item-title>{{ member.label || member.id }}</v-list-item-title>
            <v-list-item-subtitle>{{ member.id }}</v-list-item-subtitle>
            <template #append>
              <v-select
                class="desk-members__role"
                :model-value="member.role"
                :items="roles"
                density="compact"
                hide-details
                aria-label="Member role"
                :disabled="Boolean(state.busy)"
                @update:model-value="changeRole(member, $event)"
              />
              <v-btn
                icon="mdi-account-remove-outline"
                variant="text"
                color="error"
                :aria-label="`Remove ${member.id}`"
                :loading="state.busy === member.rid"
                :disabled="Boolean(state.busy)"
                @click="removeMember(member)"
              />
            </template>
          </v-list-item>
        </v-list>
        <v-form class="desk-members__form" @submit.prevent="addMember">
          <v-text-field
            v-model="state.email"
            label="User email"
            type="email"
            autocomplete="email"
            variant="outlined"
            density="comfortable"
            hide-details
            required
          />
          <v-select
            v-model="state.role"
            class="desk-members__new-role"
            :items="roles"
            label="Role"
            variant="outlined"
            density="comfortable"
            hide-details
          />
          <v-btn
            type="submit"
            color="primary"
            variant="flat"
            prepend-icon="mdi-account-plus-outline"
            :loading="state.busy === 'add'"
            :disabled="!state.email.trim() || Boolean(state.busy)"
          >
            Add
          </v-btn>
        </v-form>
      </v-card-text>
      <v-card-actions>
        <v-spacer />
        <v-btn variant="text" @click="open = false">Close</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<style scoped>
.desk-members__form {
  display: flex;
  align-items: flex-start;
  gap: var(--md-space-2);
}

.desk-members__role {
  width: 132px;
}

.desk-members__new-role {
  max-width: 150px;
}

@media (max-width: 600px) {
  .desk-members__form {
    flex-direction: column;
  }

  .desk-members__form > * {
    width: 100%;
    max-width: none !important;
  }

  .desk-members__role {
    width: 100%;
  }
}
</style>
