<script setup lang="ts">
import { ref, shallowRef } from "vue";
import { useRouter } from "vue-router";
import AppSwitch from "../common/AppSwitch.vue";
import AppSvgIcon from "../layout/AppSvgIcon.vue";
import { createVote } from "../../api/vote";
import { showToast } from "../../utils/toast";
const router = useRouter();
const emit = defineEmits(["cancel"]);
const creating = shallowRef(false);
const form = ref({
  title: "",
  description: "",
  isMultiple: false,
  isRealTimeVisible: true,
  endAt: "",
  options: ["", ""],
});

  if (!form.value.endAt) {
    const d = new Date(Date.now() + 24 * 60 * 60 * 1000);
    const pad = (n: number) => String(n).padStart(2, "0");
    form.value.endAt =
      `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` +
      `T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }
function addOption(): void {
  if (form.value.options.length >= 8) return;
  form.value.options.push("");
}

function removeOption(index: number): void {
  if (form.value.options.length <= 2) return;
  form.value.options.splice(index, 1);
}

async function handleCreate(): Promise<void> {
  if (creating.value) return;
  const title = form.value.title.trim();
  if (!title) {
    showToast("请输入投票标题", "error");
    return;
  }
  const options = form.value.options.map((o) => o.trim()).filter(Boolean);
  if (options.length < 2) {
    showToast("至少需要 2 个有效选项", "error");
    return;
  }
  if (!form.value.endAt) {
    showToast("请选择截止时间", "error");
    return;
  }
  const endAtDate = new Date(form.value.endAt);
  if (isNaN(endAtDate.getTime()) || endAtDate.getTime() <= Date.now()) {
    showToast("截止时间须晚于当前时间", "error");
    return;
  }

  creating.value = true;
  try {
    const { id } = await createVote({
      title,
      description: form.value.description.trim() || undefined,
      options,
      isMultiple: form.value.isMultiple,
      isRealTimeVisible: form.value.isRealTimeVisible,
      endAt: endAtDate.toISOString(),
    });
    showToast("投票已发布", "success");
    await router.replace({name:"vote-detail",params:{id}});
  } catch {
    // 请求失败时保留内容。
  } finally { creating.value = false; }
}
</script>
<template>
  <section class="space-y-5">
      <div class="space-y-4">
        <div>
          <label class="mb-1.5 block text-xs font-medium text-ink-secondary">投票标题 *</label>
          <input
            v-model="form.title"
            class="input-base"
            placeholder="例如：本周电影之夜放哪一部？"
            maxlength="100"
          />
        </div>

        <div>
          <label class="mb-1.5 block text-xs font-medium text-ink-secondary">补充说明</label>
          <textarea
            v-model="form.description"
            class="input-base min-h-[68px] resize-y"
            placeholder="投票背景或规则说明（可选）"
            maxlength="500"
          />
        </div>

        <div>
          <p class="mb-1.5 text-xs font-medium text-ink-secondary">选项（至少 2 个，最多 8 个）</p>
          <div class="space-y-2">
            <div
              v-for="(_option, index) in form.options"
              :key="index"
              class="flex items-center gap-2"
            >
              <input
                v-model="form.options[index]"
                class="input-base flex-1"
                :placeholder="`选项 ${index + 1}`"
                maxlength="100"
              />
              <button
                v-if="form.options.length > 2"
                type="button"
                class="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-ink-muted hover:bg-danger-soft hover:text-danger pressable"
                aria-label="删除选项"
                @click="removeOption(index)"
              >
                <AppSvgIcon name="trash" :size="15" />
              </button>
            </div>
          </div>
          <button
            v-if="form.options.length < 8"
            type="button"
            class="mt-2 inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
            @click="addOption"
          >
            <AppSvgIcon name="plus" :size="14" />
            添加选项
          </button>
        </div>

        <div>
          <label class="mb-1.5 block text-xs font-medium text-ink-secondary">截止时间 *</label>
          <input v-model="form.endAt" type="datetime-local" class="input-base" />
        </div>

        <div class="divide-y divide-subtle rounded-xl border border-subtle bg-canvas-soft px-3.5">
          <div class="flex items-center justify-between gap-3 py-2.5">
            <span class="text-sm text-ink">允许多选</span>
            <AppSwitch v-model="form.isMultiple" aria-label="允许多选" />
          </div>
          <div class="flex items-center justify-between gap-3 py-2.5">
            <div>
              <span class="block text-sm text-ink">实时公开票数</span>
              <span class="block text-xs text-ink-muted">关闭后仅在截止时展示结果</span>
            </div>
            <AppSwitch v-model="form.isRealTimeVisible" aria-label="实时公开票数" />
          </div>
        </div>
      </div>

        <div class="flex items-center justify-end gap-2.5">
          <button
            type="button"
            class="btn-secondary flex-1 sm:flex-none"
            :disabled="creating"
            @click="emit('cancel')"
          >
            取消
          </button>
          <button
            type="button"
            class="btn-primary flex-1 sm:flex-none"
            :disabled="creating"
            @click="handleCreate"
          >
            {{ creating ? "创建中…" : "发布投票" }}
          </button>
        </div>
  </section>
</template>
