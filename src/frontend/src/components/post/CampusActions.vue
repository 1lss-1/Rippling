<script setup lang="ts">
import { ref, onMounted } from "vue";
import { apiGet, apiPost } from "../../api/client";
import { showToast } from "../../utils/toast";
const props = defineProps<{ id: string }>();
const info = ref<{
  dispute?: { detail: string };
  distribution?: { direction:number; expires:number };
  saved: boolean;
  annotate: boolean;
  note?: { note: string; source: string };
}>();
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
      detail: action === "clear" ? "撤销标记" : detail.value,
      source: source.value,
    });
    mode.value = detail.value = source.value = "";
    showToast(
      "已更新",
      "success",
    );
    await load();
  } catch {
    /* API 显示错误，保留输入 */
  } finally {
    busy.value = false;
  }
}
const hours=ref(24), reason=ref("");
async function adjust(direction:number){
  if(busy.value || !reason.value.trim())return;
  busy.value=true;
  try {
    await apiPost("/api/campus/distribution",{id:props.id,direction,hours:hours.value,reason:reason.value});
    reason.value="";
    await load();
    showToast("推荐设置已更新","success");
  } catch { /* API 提示 */ } finally {busy.value=false}
}
function toggleSave() {
  if (info.value) void send(info.value.saved ? 'unsave' : 'save');
}
defineExpose({info,toggleSave});
</script>
<template>
  <details v-if="info?.distribution" class="mt-3 rounded-xl bg-hover p-3 text-sm">
    <summary class="cursor-pointer font-bold">推荐管理 · {{["限流中","正常推荐","推流中"][info.distribution.direction+1]}}</summary>
    <p v-if="info.distribution.expires" class="mt-2">到期时间 {{new Date(info.distribution.expires*1000).toLocaleString("zh-CN")}}</p>
    <p class="my-2 text-ink-muted">仅调整推荐排序。限流期间不进入热点榜，原帖和关注页仍可访问。</p>
    <select v-model="hours" class="input-base" aria-label="调整时长"><option v-for="n in [6,24,72]" :key="n" :value="n">{{n}} 小时</option></select>
    <input class="input-base my-2" v-model.trim="reason" maxlength="200" placeholder="填写调整原因（必填）">
    <div class="flex gap-3">
      <button v-for="n in [1,-1,0]" :key="n" :disabled="busy||!reason||(!n&&!info.distribution.direction)" class="text-primary font-bold disabled:opacity-40" @click="adjust(n)">{{["限流","恢复正常","推流"][n+1]}}</button>
    </div>
  </details>
  <section v-if="info && (info.annotate || info.note || info.dispute)" class="mt-4 space-y-3 text-sm">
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
      <textarea
        v-model.trim="detail"
        class="input-base"
        required
        maxlength="500"
        placeholder="补充可核实的背景，说明会公开展示"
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
