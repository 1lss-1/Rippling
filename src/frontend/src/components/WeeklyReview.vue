<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { apiGet } from "../api/client";
const rows = ref<{ week: string; metric: string; total: number }[]>([]);
const metric = ref("open");
const labels = {
  open: "收到举报案件",
  second: "转入复审",
  kept: "保留",
  removed: "撤下",
  appeal: "收到申诉",
  restored: "恢复",
  upheld: "维持撤下",
};
const weeks = computed(() =>
  Array.from(new Set(rows.value.map((r) => r.week)), (week) => ({
    week,
    total:
      rows.value.find((r) => r.week === week && r.metric === metric.value)
        ?.total ?? 0,
  })),
);
const max = computed(() => Math.max(1, ...weeks.value.map((w) => w.total)));
const selected = ref(4);
onMounted(async () => {
  try {
    rows.value = await apiGet("/api/campus/weekly");
  } catch {
    /* 待办独立可用 */
  }
});
</script>
<template>
  <details v-if="weeks.length" class="rounded-xl bg-canvas-soft p-4">
    <summary>审核周报 · 北京时间</summary>
    <select v-model="metric" aria-label="周报指标" class="input-base my-3">
      <option v-for="(label, key) in labels" :key="key" :value="key">
        {{ label }}
      </option>
    </select>
    <div class="grid grid-cols-6 gap-1">
      <button
        v-for="(w, i) in weeks"
        :key="w.week"
        class="flex flex-col items-center justify-end text-xs"
        :aria-pressed="i === selected"
        @click="selected = i"
      >
        {{ w.total
        }}<span
          class="my-2 w-4 rounded-t bg-primary"
          :class="i === selected ? '' : 'opacity-40'"
          :style="{ height: Math.max(2, (70 * w.total) / max) + 'px' }"
        />
        {{ i === 5 ? "本周" : w.week.slice(5) }}
      </button>
    </div>
    <p class="mt-3 text-xs">
      {{ weeks[selected]?.week }} 起 · {{ weeks[selected]?.total }} 件{{
        selected === 5 ? "（截至现在）" : ""
      }}
    </p>
    <p class="mt-1 text-xs text-ink-muted">
      仅统计新审核流程启用后的事件，未导入旧工单。
    </p>
  </details>
</template>
