<script setup lang="ts">
import { ref, onMounted } from "vue";
import { apiGet, apiPost } from "../../api/client";
import { showToast } from "../../utils/toast";
const props = defineProps<{ id: string }>();
const info = ref<{
  dispute?: { detail: string };
  saved: boolean;
  annotate: boolean;
  note?: { note: string; source: string };
}>();
const privacy = ref(false);
const mode = ref(""),
  detail = ref(""),
  source = ref(""),
  busy = ref(false);
async function load() {
  info.value = await apiGet("/api/campus/post", { params: { id: props.id } });
}
onMounted(() => load().catch(() => {}));
async function send(action: string) {
  if (busy.value) return;
  busy.value = true;
  try {
    await apiPost("/api/campus/post", {
      action,
      id: props.id,
      privacy: privacy.value,
      detail: action === "clear" ? "撤销标记" : detail.value,
      source: source.value,
    });
    privacy.value = false;
    mode.value = detail.value = source.value = "";
    showToast(
      action === "report" ? "举报已提交，请在消息中查看结果" : "已更新",
      "success",
    );
    await load();
  } catch {
    /* API 显示错误，保留输入 */
  } finally {
    busy.value = false;
  }
}
</script>
<template>
  <section v-if="info" class="mt-4 space-y-3 text-sm">
    <aside
      v-if="info.dispute"
      class="border-l-2 border-primary bg-accent-soft p-3 break-words"
    >
      <strong>存在争议 · 仅供参考</strong>
      <p>{{ info.dispute.detail }}</p>
      <button v-if="info.annotate" @click="send('clear')" class="text-primary">
        撤销标记
      </button>
    </aside>
    <aside v-if="info.note" class="border-l-2 border-primary bg-accent-soft p-3">
      <strong class="text-primary">社区批注</strong>
      <p class="whitespace-pre-wrap break-words">{{ info.note.note }}</p>
      <p class="break-all text-xs text-ink-muted">
        来源 · {{ info.note.source }}
      </p>
    </aside>
    <div class="flex flex-wrap gap-5 font-medium text-primary">
      <button
        v-if="info.annotate"
        @click="
          mode = 'dispute';
          detail = '';
        "
      >
        标记争议
      </button>
      <button :disabled="busy" @click="send(info.saved ? 'unsave' : 'save')">
        {{ info.saved ? "取消收藏" : "收藏" }}
      </button>
      <button
        @click="
          mode = 'report';
          detail = '';
        "
      >
        举报
      </button>
      <button
        v-if="info.annotate"
        @click="
          mode = 'note';
          detail = info.note?.note || '';
          source = info.note?.source || '';
        "
      >
        社区批注
      </button>
    </div>
    <form v-if="mode" class="space-y-2" @submit.prevent="send(mode)">
      <label v-if="mode === 'report'" class="block"
        ><input type="checkbox" v-model="privacy" />
        涉及个人信息泄露，请优先处理</label
      >
      <textarea
        v-model.trim="detail"
        class="input-base"
        required
        maxlength="500"
        :placeholder="
          mode === 'report'
            ? '说明举报原因，仅审核人员可见'
            : '补充可核实的背景，说明会公开展示'
        "
      />
      <input
        v-if="mode === 'note'"
        v-model.trim="source"
        required
        class="input-base"
        maxlength="200"
        placeholder="注明来源"
      />
      <button class="btn-primary" :disabled="busy || !detail">提交</button>
      <button type="button" class="ml-4" @click="mode = ''">取消</button>
    </form>
  </section>
</template>
