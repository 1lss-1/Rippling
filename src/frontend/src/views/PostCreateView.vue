<!--
  发帖页（极简表单页：写作/预览 AppTabs + 板块 AppSelect）

  表单：
    - 标题（100 字限制）
    - 正文 Markdown 编辑器（AppTabs 写作 / 预览，1000 字限制）
    - 可见性：公开 / 仅自己/ 板块（AppSelect）
    - 图片上传：选图 → 压缩 → 传 B2 → 在光标处插入 Markdown 图片
  提交成功 → 跳转帖子详情。
-->
<script setup lang="ts">
import {useSeason} from '../stores/season'
const season = useSeason()
import ImageLightbox from "../components/common/ImageLightbox.vue";
import PollEditor from "../components/post/PollEditor.vue";
import { useAuthStore } from "../stores/auth";
import { watch, computed, onMounted, ref, shallowRef } from "vue";
import { useRoute, useRouter } from "vue-router";
import MarkdownRenderer from "../components/markdown/MarkdownRenderer.vue";
import AppSvgIcon from "../components/layout/AppSvgIcon.vue";
import AppTabs, { type TabOption } from "../components/common/AppTabs.vue";
import AppSelect, { type SelectOptionItem } from "../components/common/AppSelect.vue";
import { createPost } from "../api/post";
import { uploadImage, MAX_IMAGE_SIZE } from "../api/upload";
import { preparePostPhoto } from "../utils/compressImage";
import { getBlockDetail, getBlockList } from "../api/block";
import { showToast } from "../utils/toast";
import type { BlockInfo } from "../types";

const route = useRoute();
const poll = ref(route.query.type === "vote");
const router = useRouter();

// ------------------------------------------------------------
//  表单状态
// ------------------------------------------------------------

const TITLE_LIMIT = 100;
const CONTENT_LIMIT = 1000;

const title = shallowRef("");
const content = shallowRef("");
const selectedPhoto = shallowRef(-1);
// Keep uploads separate while writing. Existing APIs accept Markdown in the post body.
const attachments = ref<string[]>([]);
const imageMarkup = computed(() => attachments.value.map(url => `![图片](${url})`).join("\n"));
const postBody = computed(() => [content.value.trim(), imageMarkup.value].filter(Boolean).join("\n\n"));
const editorTab = shallowRef<"write" | "preview">("write");
const submitting = shallowRef(false);

const EDITOR_TABS: readonly TabOption[] = [
  { value: "write", label: "编辑" },
  { value: "preview", label: "预览" },
];

function onEditorTabChange(val: string): void {
  editorTab.value = val === "preview" ? "preview" : "write";
}

/** 发布模式：公开 / 仅自己 / 板块 */
type PublishMode = "public" | "private" | "block";
const mode = shallowRef<PublishMode>("public");

const MODE_OPTIONS: readonly { value: PublishMode; label: string }[] = [
  { value: "public", label: "全校广场" },
  { value: "private", label: "仅自己" },
  { value: "block", label: "指定社区" },
];

// ------------------------------------------------------------
//  板块选择
// ------------------------------------------------------------

const blocks = ref<BlockInfo[]>([]);
const blocksLoading = shallowRef(false);
const selectedBlockId = shallowRef("");

import {getMyPermissions} from "../utils/myPermissions";
import {ALL_SITE_PERMISSION_MASK} from "../utils/permission";
const unlimited=ref(false);
onMounted(async()=>{unlimited.value=(await getMyPermissions())===String(ALL_SITE_PERMISSION_MASK)});
const auth = useAuthStore();
const draftKey = "ly.draft."+auth.userId+"."+String(route.query.blockId||"");
const draftStatus = ref("");
let requestId = crypto.randomUUID();
let published = false;
try {
  const draft = JSON.parse(sessionStorage.getItem(draftKey)||"null");
  if(draft && auth.userId){
    title.value=draft.title;content.value=draft.content;mode.value=draft.mode==="selected" ? "private" : draft.mode;
    if (Array.isArray(draft.images)) {
      attachments.value = draft.images.filter((url: unknown) =>
        typeof url === "string" && /^\/api\/image\?key=[^\s)]+$/.test(url));
    }
    selectedBlockId.value=draft.block;requestId=draft.token;
    draftStatus.value="已恢复本标签页的草稿，请核对可见范围";
  }
} catch { draftStatus.value="无法恢复草稿"; }
watch([title,content,attachments,mode,selectedBlockId],()=>{
  if(published || !auth.userId) return;
  requestId=crypto.randomUUID();
  try {
    if(!title.value && !postBody.value){ sessionStorage.removeItem(draftKey);draftStatus.value="";return; }
    sessionStorage.setItem(draftKey,JSON.stringify({title:title.value,content:content.value,images:attachments.value,mode:mode.value,
      block:selectedBlockId.value,token:requestId}));
    draftStatus.value="草稿已保存在本标签页";
  } catch {draftStatus.value="浏览器无法保存草稿";}
},{deep:true,flush:"sync"});

const blockOptions = computed<SelectOptionItem[]>(() =>
  blocks.value.map((b) => ({
    value: b.id,
    label: b.name,
  }))
);

async function loadBlocks(): Promise<void> {
  if (blocks.value.length > 0 || blocksLoading.value) return;
  blocksLoading.value = true;
  try {
    blocks.value = await getBlockList();
  } catch {
    // client.ts 已自动 Toast
  } finally {
    blocksLoading.value = false;
  }
}

function selectMode(next: PublishMode): void {
  mode.value = next;
  if (next === "block") void loadBlocks();
}

// ------------------------------------------------------------
//  提交
// ------------------------------------------------------------

const validationError = computed(() => {
  if (new Set(content.value.match(/#[\p{L}\p{N}_]+/gu)).size>3) return "最多选择三个话题";
  if (!postBody.value) return "请写下正文或添加图片";
  if (title.value.length > TITLE_LIMIT) return `标题最多 ${TITLE_LIMIT} 字`;
  if (attachments.value.length && postBody.value.length > CONTENT_LIMIT)
    return `图文内容超出限制，请减少 ${postBody.value.length - CONTENT_LIMIT} 个字符或移除图片`;
  if (content.value.length > CONTENT_LIMIT) return `正文最多 ${CONTENT_LIMIT} 字`;
  if (mode.value === "block" && !selectedBlockId.value) return "请选择社区，或切换到全校广场";
  return "";
});

async function onSubmit(): Promise<void> {
  if (validationError.value || uploadingImage.value || submitting.value) return;
  submitting.value = true;
  try {
    const result = await createPost({
      requestId,
      title: title.value.trim() || undefined,
      content: postBody.value,
      visibility: mode.value === "private" ? "private" : "public",
      blockId: mode.value === "block" ? selectedBlockId.value : undefined,
    });
    published=true;
    try { sessionStorage.removeItem(draftKey); } catch { /* 存储不可用 */ }
    showToast("发布成功", "success");
    void router.replace({ name: "post-detail", params: { id: result.id } });
  } catch {
    draftStatus.value="暂时无法确认发布结果，草稿已保留";
  } finally {
    submitting.value = false;
  }
}

// ------------------------------------------------------------
//  图片上传
// ------------------------------------------------------------


const imageInputEl = ref<HTMLInputElement | null>(null);
const uploadingImage = shallowRef(false);

function onUploadImage(): void {
  if (uploadingImage.value || submitting.value) return;
  imageInputEl.value?.click();
}

async function onImagePicked(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = "";
  if (!file || uploadingImage.value || submitting.value) return;

  if (!file.type.startsWith("image/")) {
    showToast("请选择图片文件", "error");
    return;
  }
  if (file.size > MAX_IMAGE_SIZE) {
    showToast("图片较大，正在压缩…", "info");
  }

  uploadingImage.value = true;
  try {
    const compressed = await preparePostPhoto(file, 1536 * 1024).catch((error) => {
      showToast(error instanceof Error ? error.message : "图片处理失败，请重试", "error");
      return null;
    });
    if (!compressed) return;
    const thumbnail = await preparePostPhoto(file, 256 * 1024, true);
    const { url } = await uploadImage(compressed, thumbnail);

    attachments.value.push(url);
    editorTab.value = "write";
    showToast("图片已添加", "success");
  } catch {
    // uploadImage 已 Toast
  } finally {
    uploadingImage.value = false;
  }
}

const previewContent = computed(() => postBody.value || "写下正文或添加图片后即可预览");

onMounted(async () => {
  // 先确定来源，列表加载完成后不再改变用户选择的发布范围。
  const source = route.query.blockId;
  if (!draftStatus.value && typeof source === "string" && source) {
    mode.value = "block";
    selectedBlockId.value = source;
  }
  if (mode.value !== "block") return;
  const id = selectedBlockId.value;
  await loadBlocks();
  if (id && !blocks.value.some((b) => b.id === id)) {
    try {
      const detail = await getBlockDetail(id);
      blocks.value = [{ ...detail }, ...blocks.value];
    } catch {
      // 无权访问时不补充吧信息。
    }
  }
});

</script>

<template>
  <form
    class="mx-auto max-w-2xl space-y-5 px-4 pb-[calc(8rem+env(safe-area-inset-bottom))] pt-4 sm:px-5 lg:pb-10 sm:pt-5"
    @submit.prevent="!poll && onSubmit()"
  >
    <p v-if="season.active" class="scene-postmark">{{season.active.colors[4]}}　{{season.active.name}}　/　{{season.active.title}}</p>
    <p v-if="draftStatus" role="status" class="text-xs text-ink-muted">{{draftStatus}}</p>
    <fieldset :disabled="submitting" class="min-w-0 space-y-5">
    <nav class="flex items-center border-b border-subtle text-center text-[15px] font-semibold" aria-label="发布类型">
      <button v-for="(name,i) in ['帖子','投票']" :key="name" type="button"
        class="flex-1 py-3" :class="poll === Boolean(i) ? 'border-b-[3px] border-current' : 'text-ink-muted'"
        :aria-pressed="poll === Boolean(i)" @click="poll=Boolean(i)">{{ name }}</button>
      <RouterLink class="flex-1 py-3 text-ink-muted hover:bg-hover" to="/confession?compose=1">匿名留言</RouterLink>
    </nav>
    <PollEditor v-show="poll" @cancel="poll=false" />
    <div v-show="!poll" class="space-y-5">
    <!-- 发布范围 -->
    <section>
      <h2 class="mb-2 text-sm font-medium text-ink">发布到</h2>
      <div class="grid grid-cols-3 gap-1" role="radiogroup" aria-label="发布范围">
        <button
          v-for="option in MODE_OPTIONS"
          :key="option.value"
          type="button"
          role="radio"
          :aria-checked="mode === option.value"
          class="rounded-full border px-0.5 py-2 text-xs font-medium pressable"
          :class="
            mode === option.value
              ? 'border-primary bg-accent-soft text-primary'
              : 'border-subtle bg-surface text-ink-secondary hover:bg-hover hover:text-ink'
          "
          @click="selectMode(option.value)"
        >
          {{ option.label }}
        </button>
      </div>

      <!-- 板块选择器（AppSelect） -->
      <div v-if="mode === 'block'" class="mt-3 space-y-1.5">
        <AppSelect
          v-model="selectedBlockId"
          :options="blockOptions"
          :disabled="blocksLoading"
          :placeholder="blocksLoading ? '正在加载社区…' : '选择社区'"
          aria-label="选择社区"
        />
        <p class="px-0.5 text-xs text-ink-muted">
          仅成员可在吧内发帖。要全局发布，请选「全校广场」。
        </p>
      </div>
    </section>

    <!-- 标题输入 -->
    <div>
      <div class="mb-1.5 flex items-baseline justify-between">
        <label for="post-title" class="text-sm font-medium text-ink">
          标题
          <span class="ml-1 text-xs font-normal text-ink-muted">可选</span>
        </label>
        <span class="text-xs tabular-nums text-ink-muted">
          {{ title.length }}/{{ TITLE_LIMIT }}
        </span>
      </div>
      <input
        id="post-title"
        v-model="title"
        name="title"
        type="text"
        autocomplete="off"
        class="input-base font-medium"
        placeholder="添加标题"
        :maxlength="TITLE_LIMIT"
      />
    </div>

    <!-- 正文编辑器（AppTabs 写作 / 预览） -->
    <div>
      <div class="mb-1.5 flex items-center justify-between gap-2">
        <label for="post-content" class="text-sm font-medium text-ink">正文</label>
        <AppTabs
          :model-value="editorTab"
          :items="EDITOR_TABS"
          variant="pills"
          aria-label="编辑与预览切换"
          @update:model-value="onEditorTabChange"
        />
      </div>

      <div
        class="rounded-xl border border-strong bg-surface transition-colors focus-within:border-primary"
      >
        <div v-if="editorTab === 'preview'" class="min-h-[140px] p-4">
          <MarkdownRenderer :content="previewContent" size="reading" />
        </div>
        <textarea
          v-else
          id="post-content"
          v-model="content"
          name="content"
          rows="5"
          class="min-h-[140px] w-full resize-y bg-transparent p-4 text-[15px] leading-[1.7] text-ink outline-none placeholder:text-ink-muted"
          :placeholder="season.active?.prompt||'分享校园里的新鲜事…'"
          :maxlength="CONTENT_LIMIT"
        />

        <div v-if="attachments.length && editorTab === 'write'" class="flex gap-2 overflow-x-auto p-3" aria-label="已添加的图片">
          <div v-for="(photo, i) in attachments" :key="i" class="relative shrink-0">
            <button type="button" @click="selectedPhoto = i">
              <img :src="photo" class="h-24 w-24 rounded-xl object-cover" :alt="`预览图片 ${i+1}`" />
            </button>
            <button type="button" :aria-label="`移除图片 ${i+1}`" :disabled="submitting"
              class="absolute top-1 right-1 grid h-7 w-7 place-items-center rounded-full bg-black/70 text-white"
              @click="attachments.splice(i, 1)"><AppSvgIcon name="close" :size="16" /></button>
          </div>
        </div>
        <ImageLightbox v-if="selectedPhoto >= 0" open :urls="attachments"
          v-model:index="selectedPhoto" @close="selectedPhoto = -1" />
        <!-- 底部工具行 -->
        <div class="flex items-center gap-3 border-t border-subtle px-3.5 py-2.5">
          <button
            type="button"
            class="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-medium text-ink-secondary hover:bg-hover hover:text-ink pressable disabled:opacity-50"
            :disabled="uploadingImage || submitting"
            @click="onUploadImage"
          >
            <AppSvgIcon name="image" :size="15" />
            <span>{{ uploadingImage ? "上传中…" : "添加图片" }}</span>
          </button>
          <input
            ref="imageInputEl"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            class="hidden"
            @change="onImagePicked"
          />
          <span class="ml-auto text-xs tabular-nums text-ink-muted">
            {{ content.length }}/{{ CONTENT_LIMIT }}
          </span>
        </div>
      </div>
    </div>

    <p class="rounded-xl bg-canvas-soft p-3 text-sm">
      {{mode==="block" ? "发布到 "+(blocks.find(b=>b.id===selectedBlockId)?.name||"待选社区")+"" :
        mode==="private" ? "仅自己可见" : "全校广场 · 公开"}}
      <span class="mt-1 block text-xs text-ink-muted">在正文中输入 # 添加话题，最多 3 个</span>
    </p>
    <p v-if="!unlimited" class="text-xs text-ink-muted">每周可上传 6 张图片，周一零点重置。反馈截图不占用此额度。</p>
    <!-- 校验提示 -->
    <p
      v-if="validationError && postBody"
      role="alert"
      class="text-xs text-danger"
    >
      {{ validationError }}
    </p>

    <!-- 提交按钮 -->
    <button
      type="submit"
      class="btn-primary w-full !py-2.5 text-sm disabled:opacity-50"
      :disabled="Boolean(validationError) || uploadingImage || submitting"
    >
      {{ submitting ? "发布中…" : "发布帖子" }}
    </button>
    </div>
    </fieldset>
  </form>
</template>
