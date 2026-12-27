<script setup lang="ts">
import ReviewReasons from "../components/ReviewReasons.vue";
import EvidenceImage from "../components/EvidenceImage.vue";
import FeedbackNav from "../components/FeedbackNav.vue";
import TicketListView from "./TicketListView.vue";
import {formatDateTime} from "../utils/format";
import { computed, ref, watch } from "vue";
import { useRoute,useRouter } from "vue-router";
import { apiGet, apiPost } from "../api/client";
import { showToast } from "../utils/toast";
type Row = {
  id: string;
  state: string;
  risk?: number;
  title?: string;
  content?: string;
  detail?: string;
  screenshots?: string;
  mine?: number;
  created: string;
  reason?: string;
  appeal?: string;
  reply?: string;
  postId?: string;
};
const labels: Record<string, string> = {
  open: "待初审",
  second: "待复审",
  kept: "已保留",
  removed: "已撤下",
  appeal: "申诉待处理",
  restored: "已恢复",
  upheld: "维持撤下",
  expired: "原帖已变更",
};
const props=defineProps<{moderating?:boolean;otherReports?:boolean;otherCount?:number;appeals?:boolean}>();
const emit=defineEmits(["refresh"]);
const router=useRouter();
const route = useRoute(),
  queue = computed(() => !!props.moderating),
  saved = computed(() => route.name === "saved");
const rows = ref<Row[]>([]),
  loading = ref(false),
  error = ref(false),
  sending = ref(false),
  more = ref(false),
  offset = ref(0);
const messages = ref<Record<string, string>>({});
const filter = ref("");
const picked = ref("");
const visible = computed(() =>
  picked.value ? rows.value.filter((r) => r.id === picked.value) : rows.value,
);
function waitTime(time: string) {
  if (!time) return "时间未知";
  const mins = Math.max(
    0,
    Math.floor((Date.now() - Date.parse(time.replace(" ", "T") + "Z")) / 60000),
  );
  return mins < 60 ? mins + " 分钟" : Math.floor(mins / 60) + " 小时";
}
let epoch = 0;
async function load(append = false) {
  const version = ++epoch;
  if (!append) {
    picked.value = "";
    rows.value = [];
    more.value = false;
    offset.value = 0;
  }
  loading.value = true;
  error.value = false;
  try {
    if (saved.value) {
      const data = await apiGet<{ items: Row[]; more: boolean }>(
        "/api/campus/saved",
        { params: { offset: offset.value } },
      );
      if (epoch !== version) return;
      rows.value.push(...data.items);
      more.value = data.more;
      offset.value += 10;
    } else {
      const data = await apiGet<Row[]>("/api/campus/cases", {
        params: {
          scope:props.appeals?"appeals":"reports",
          queue: queue.value ? 1 : 0,
          offset: offset.value,
          filter: filter.value,
        },
      });
      if (epoch === version) {
        rows.value.push(...data);
        more.value = data.length === 30;
        offset.value += data.length;
      }
    }
  } catch {
    if (epoch === version) error.value = true;
  } finally {
    if (epoch === version) loading.value = false;
  }
}
watch(
  () => [route.name,route.query.group,route.query.filter],
  () => {
    if(!saved.value&&!props.appeals&&route.query.group==="other"&&(!queue.value||props.otherReports))return;
    messages.value = {};
    filter.value = queue.value && ["privacy","open","second","appeal"].includes(String(route.query.filter)) ? String(route.query.filter) : "";
    void load();
  },
  { immediate: true },
);
async function decide(item: Row, action: string) {
  const detail = messages.value[item.id]?.trim();
  if (!detail) {
    showToast("请填写说明", "error");
    return;
  }
  if (sending.value) return;
  sending.value = true;
  try {
    await apiPost("/api/campus/decision", {
      id: item.id,
      state: item.state,
      action,
      detail,
    });
    delete messages.value[item.id];
    showToast("已提交", "success");
    emit("refresh");
    await load();
  } catch {
    /* 保留输入，用户可刷新确认状态 */
  } finally {
    sending.value = false;
  }
}
</script>
<template>
  <FeedbackNav v-if="!saved && !queue && !appeals" />
  <nav v-if="!saved && !appeals && (!queue || otherReports)" class="flex gap-2 px-4 py-3 text-sm font-semibold">
    <RouterLink replace v-for="[key,label] in [['posts','帖子与评论'],['other','私信等举报']]" :key="key"
      :to="{query:{tab:queue?'reports':undefined,group:key}}"
      class="rounded-full px-4 py-2" :class="(route.query.group||'posts')===key?'bg-ink text-canvas':'bg-hover'">{{ label }}<span v-if="key==='other' && otherCount"> · {{ otherCount }}</span></RouterLink>
  </nav>
  <TicketListView v-if="!saved && !appeals && (!queue || otherReports) && route.query.group==='other'" reports :staff="queue" @refresh="emit('refresh')" />
  <section v-else-if="!appeals || rows.length || error" class="case-list">
    <div class="flex justify-between">
      <strong>{{
        queue ? "待处理举报与申诉" : saved ? "我的收藏" : appeals?"内容处置与申诉":"举报进度"
      }}</strong>
      <button class="text-primary" :disabled="loading" @click="load();emit('refresh')">
        刷新
      </button>
    </div>

    <p v-if="queue" class="text-sm text-ink-secondary">
      优先显示隐私举报，同类按等待时间排列。建议撤下须由另一位管理员确认。
    </p>
    <div v-if="queue" class="case-tools flex flex-wrap gap-2 items-center">
      <select
        data-tour="case-filter" aria-label="案件分类"
        v-model="filter"
        class="input-base"
        @change="router.replace({query:{...route.query,filter:filter||undefined}})"
      >
        <option value="">全部待办</option>
        <option value="privacy">隐私风险</option>
        <option value="open">初审</option>
        <option value="second">复审</option>
        <option value="appeal">申诉</option>
      </select>
      <button
        data-tour="choose-case" v-if="!picked && rows.length"
        class="btn-primary"
        @click="picked = rows[0].id"
      >
        按推荐接单
      </button>
      <button v-if="picked" class="btn-secondary" @click="picked = ''">
        返回自选列表
      </button>
    </div>

    <p v-if="error" role="alert">加载失败，请确认权限后刷新。</p>
    <p v-else-if="loading">加载中…</p>
    <p v-else-if="!rows.length" class="py-12 text-center text-ink-muted">
      {{queue?"暂无符合条件的待办":"你还没有举报过帖子或评论"}}
    </p>
    <article
      v-for="row in visible"
      :key="row.id"
      class="space-y-3 border-b border-subtle pb-4 [overflow-wrap:anywhere]"
    >
      <RouterLink
        v-if="saved"
        :to="'/post/' + row.id"
        class="block py-2 font-semibold"
        >{{ row.title }}</RouterLink
      >
      <template v-else>
        <div class="flex flex-wrap justify-between gap-1">
          <strong class="text-primary">{{ labels[row.state] }}</strong><time
            class="text-xs text-ink-muted"
            >{{ formatDateTime(row.created.replace(" ","T")+"Z") }}</time
          >
        </div>
        <div v-if="queue" class="flex flex-wrap items-center gap-2 text-xs">
          <strong class="text-danger" v-if="row.risk">隐私风险</strong>
          <span :class="{'text-danger':Date.now()-Date.parse(row.created.replace(' ','T')+'Z')>=86400000}">已等待 {{ waitTime(row.created) }}</span>
          <button v-if="!picked" class="ml-auto text-sm font-semibold text-primary" @click="picked = row.id">
            单独查看
          </button>
        </div>
        <h2 v-if="row.title" class="font-semibold">{{ row.title }}</h2>
        <p v-if="row.content" class="whitespace-pre-wrap">{{ row.content }}</p>
        <RouterLink
          v-if="queue && row.state !== 'appeal'"
          :to="'/post/' + row.postId"
          class="text-primary"
          >查看原帖与批注</RouterLink
        >
        <p
          v-if="row.detail"
          class="whitespace-pre-wrap border-l-2 border-primary pl-3 text-ink-secondary"
        >
          {{ queue?"举报材料":"我的举报理由" }} · {{ row.detail }}
          <EvidenceImage v-for="key in row.screenshots?.split(',')" :key="key" :object-key="key" />
        </p>
        <p v-if="row.reason">撤下理由 · {{ row.reason }}</p>
        <p v-if="row.appeal">申诉说明 · {{ row.appeal }}</p>
        <p v-if="row.reply">申诉答复 · {{ row.reply }}</p>
        <fieldset
          v-if="queue || (row.mine && row.state === 'removed')"
          :disabled="sending"
          class="space-y-3"
        >
          <ReviewReasons v-if="queue" v-model="messages[row.id]" />
          <textarea
            :aria-label="queue ? '处理理由' : '申诉说明'"
            v-model="messages[row.id]"
            maxlength="500"
            class="input-base"
            :placeholder="
              queue ? '填写处理理由，请勿包含举报人或个人信息' : '填写申诉说明'
            "
          />
          <div class="flex flex-wrap gap-2">
            <button
              v-if="!queue"
              class="btn-primary"
              @click="decide(row, 'appeal')"
            >
              提交申诉
            </button>
            <template v-else-if="row.state === 'appeal'">
              <button class="btn-primary" @click="decide(row, 'restore')">
                恢复帖子
              </button>
              <button class="btn-secondary" @click="decide(row, 'uphold')">
                维持撤下
              </button>
            </template>
            <template v-else>
              <button class="btn-primary" @click="decide(row, 'keep')">
                保留并结案
              </button>
              <button class="btn-secondary text-danger" @click="decide(row, 'remove')">
                {{ row.state === "open" ? "建议撤下，交复审" : "确认撤下" }}
              </button>
            </template>
          </div>
        </fieldset>
      </template>
    </article>
    <button
      v-if="more && !picked"
      class="btn-secondary"
      :disabled="loading"
      @click="load(true)"
    >
      加载更多
    </button>
  </section>
</template>
