<script setup lang="ts">
import { ref, onMounted } from "vue";
import { apiGet, apiPost } from "../api/client";
import { showToast } from "../utils/toast";
const props = withDefaults(defineProps<{ peer?: string }>(), { peer: "" });
const emit = defineEmits<{ change: [value: boolean] }>();
const blocked = ref<boolean | null>(null),
  busy = ref(false);
async function update(toggle = false) {
  busy.value = true;
  try {
    const path = "/api/campus/privacy";
    const result = toggle
      ? await apiPost<{ blocked: boolean }>(path, {
          peer: props.peer,
          blocked: !blocked.value,
        })
      : await apiGet<{ blocked: boolean }>(path, {
          params: { peer: props.peer },
        });
    blocked.value = result.blocked;
    emit("change", result.blocked);
    if (toggle) showToast("私信设置已更新", "success");
  } catch {
    /* 保留原状态 */
  } finally {
    busy.value = false;
  }
}
onMounted(() => update());
</script>
<template>
  <button
    type="button"
    class="text-xs text-primary px-2 py-2 shrink-0"
    :disabled="busy"
    :aria-pressed="blocked === true"
    @click="update(blocked !== null)"
  >
    {{
      blocked === null
        ? busy
          ? "读取中…"
          : "重新读取设置"
        : peer
          ? blocked
            ? "解除屏蔽"
            : "屏蔽对方"
          : blocked
            ? "恢复接收私信"
            : "拒收新私信"
    }}
  </button>
</template>
