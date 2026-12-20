<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { apiGet } from "../api/client";
type Week = { week: string; photos: number; bytes: number };
const data = ref<{ stats: Record<string, number>; weeks: Week[] }>(),
  failed = ref(false);
const selected = ref(4),
  metric = ref<"photos" | "bytes">("bytes");
const max = computed(() =>
  Math.max(1, ...(data.value?.weeks.map((w) => w[metric.value]) || [])),
);
const format = (bytes: number) => (bytes / 1048576).toFixed(2) + " MiB";
async function load() {
  failed.value = false;
  data.value = undefined;
  try {
    data.value = await apiGet("/api/campus/maintenance");
  } catch {
    failed.value = true;
  }
}
onMounted(load);
</script>
<template>
  <div class="operations">
    <button v-if="failed" class="btn-secondary" @click="load">
      权限不足或加载失败，重试
    </button>
    <p v-else-if="!data">加载中…</p>
    <template v-else>
      <div class="flex justify-between">
        <h2 class="font-semibold">运行概况</h2>
        <button class="text-primary" @click="load">刷新</button>
      </div>
      <div class="grid grid-cols-2 divide-x divide-[var(--border-subtle)]">
        <RouterLink
          v-for="item in [
            { key: 'waiting', label: '审核待办', path: '/review' },
            { key: 'requests', label: '社团申请', path: '/clubs' },
          ]"
          :key="item.key"
          :to="item.path"
          class="flex flex-col-reverse items-center gap-1 py-3 hover:bg-hover"
        >
          {{ item.label
          }}<strong class="block text-2xl text-primary">{{
            data.stats[item.key]
          }}</strong>
        </RouterLink>
      </div>
      <section class="space-y-3">
        <h2 class="font-semibold">图片上传周报</h2>
        <select class="input-base" v-model="metric" data-tour="usage" aria-label="用量指标">
          <option value="bytes">主图与缩略图合计</option>
          <option value="photos">上传张数</option>
        </select>
        <div class="grid grid-cols-6 gap-1">
          <button
            v-for="(w, i) in data.weeks"
            :key="w.week"
            :aria-pressed="selected === i"
            @click="selected = i"
            class="flex flex-col justify-end items-center text-xs"
          >
            <span
              :class="selected === i ? '' : 'opacity-40'"
              class="bg-primary w-4 rounded-t mb-2"
              :style="{ height: Math.max(2, (w[metric] / max) * 90) + 'px' }"
            />{{ i === 5 ? "本周" : w.week.slice(5) }}
          </button>
        </div>
        <p>
          {{ data.weeks[selected]?.week }} 起 ·
          {{
            metric === "bytes"
              ? format(data.weeks[selected]?.bytes)
              : data.weeks[selected]?.photos + " 张"
          }}
        </p>
        <p>
          累计登记 {{ data.stats.photos }} 张 · 已知大小
          {{ format(data.stats.bytes) }}
        </p>
        <p v-if="data.stats.bytes >= 7000000000" class="text-danger">
          已知上传量达到 10 GB 规划值的 70%，请核对存储账单。
        </p>
        <p class="text-xs text-ink-muted">
          北京时间，当前周截至现在。仅统计启用后成功登记的上传。缺少大小记录
          {{ data.stats.unknown }} 张，超过一天未绑定
          {{ data.stats.unattached }} 张。实际桶占用和流量需核对服务商账单。
        </p>
      </section>
      <section class="space-y-2">
        <h2 data-tour="backup" class="font-semibold">备份与恢复</h2>
        <p>
          尚未连接云端备份记录。发布前需核对 D1 恢复点、图片版本和代码提交。
        </p>
      </section>
      <section class="space-y-3">
        <h2 class="font-semibold">
          权限管理 · {{ data.stats.leaders }} 位在任负责人
        </h2>
        <RouterLink to="/clubs" class="block py-2 text-primary"
          >社团目录与任期审核</RouterLink
        >
        <RouterLink to="/admin" class="block py-2 text-primary"
          >账号与站点设置</RouterLink
        >
      </section>
    </template>
  </div>
</template>
