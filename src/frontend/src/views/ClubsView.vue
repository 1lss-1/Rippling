<script setup lang="ts">
import { ref, onMounted, computed } from "vue";
import { apiGet, apiPost } from "../api/client";
import { showToast } from "../utils/toast";
type Club = {
  id: string;
  name: string;
  blockId?: string;
  active: number;
  expires?: string;
};
type Application = {
  id: string;
  name: string;
  applicant: string;
  username: string;
  description: string;
  state: string;
  step: string;
  reason?: string;
  blockId?: string;
};
const data = ref<{
  admin: boolean;
  directory: Club[];
  pending: Application[];
  records: Application[];
}>();
const name = ref(""),
  selected = ref(""),
  description = ref(""),
  busy = ref(false),
  failed = ref(false);
const dates = ref<Record<string, string>>({}),
  reasons = ref<Record<string, string>>({});
const club = computed(() =>
  data.value?.directory.find((d) => d.id === selected.value),
);
const states: Record<string, string> = {
  pending: "待审核",
  approved: "已通过",
  declined: "已驳回",
  expired: "已失效",
};
async function load() {
  failed.value = false;
  try {
    data.value = await apiGet("/api/campus/clubs");
  } catch {
    failed.value = true;
    data.value = undefined;
  }
}
async function submit(action: string, id = "", text = "") {
  if (busy.value) return;
  if (action === "revoke" && !window.confirm("确定撤销该社团任期及待审申请？"))
    return;
  busy.value = true;
  try {
    await apiPost("/api/campus/clubs", {
      action,
      id,
      description: text,
      expires: dates.value[id],
    });
    if (action === "register") name.value = "";
    if (["create", "verify"].includes(action)) description.value = "";
    showToast("已提交", "success");
    await load();
  } catch {
    /* 保留申请内容 */
  } finally {
    busy.value = false;
  }
}
onMounted(load);
</script>
<template>
  <div class="space-y-5 p-4 text-sm">
    <button v-if="failed" class="btn-secondary" @click="load">
      加载失败，重试
    </button>
    <p v-else-if="!data">加载中…</p>
    <template v-else>
      <div class="rounded-2xl bg-canvas-soft p-4 space-y-2">
        <h2 class="font-semibold text-lg">社团负责人认证</h2>
        <p class="text-ink-muted">
          先认证任职，再申请建吧或接管已有社团吧。加入线上吧不会成为线下社员。
        </p>
        <select
          v-model="selected"
          aria-label="选择社团"
          class="input-base"
          @change="description = ''"
        >
          <option value="">
            {{ data.directory.length ? "选择学校社团" : "暂无已登记社团" }}
          </option>
          <option v-for="d in data.directory" :key="d.id" :value="d.id">
            {{ d.name }}
          </option>
        </select>
        <template v-if="club">
          <RouterLink
            v-if="club.active"
            class="btn-primary"
            :to="'/block/' + club.blockId"
            >管理我的社团</RouterLink
          >
          <template v-else>
            <textarea
              v-model.trim="description"
              maxlength="300"
              class="input-base"
              :placeholder="
                club.expires
                  ? '填写社团简介与吧规'
                  : '说明任职与核验方式，请勿填写联系方式或上传证件'
              "
            />
            <button
              class="btn-primary"
              :disabled="busy || !description"
              @click="
                submit(club.expires ? 'create' : 'verify', club.id, description)
              "
            >
              {{
                club.expires
                  ? club.blockId
                    ? "申请接管"
                    : "申请建吧"
                  : "提交任职认证"
              }}
            </button>
          </template>
        </template>
      </div>
      <section v-if="data.records.length">
        <h2 class="font-semibold">申请记录</h2>
        <article
          class="border-b border-subtle py-3 break-words"
          v-for="r in data.records"
          :key="r.id"
        >
          {{ r.name }} · {{ r.step === "verify" ? "认证" : "建吧或接管" }} ·
          {{ states[r.state] }}
          <p v-if="r.reason" class="text-ink-muted">{{ r.reason }}</p>
        </article>
      </section>
      <section v-if="data.admin" class="space-y-4">
        <h2 class="font-semibold">
          社团审批 · {{ data.pending.length }} 件待处理
        </h2>
        <article
          v-for="r in data.pending"
          :key="r.id"
          class="rounded-xl border border-subtle p-4 space-y-3 break-all"
        >
          <h3 class="font-semibold text-primary">
            {{ r.name }} ·
            {{ r.step === "verify" ? "任职认证" : r.blockId ? "接管" : "建吧" }}
          </h3>
          <p>{{ r.username }} · {{ r.applicant }}</p>
          <p>{{ r.description }}</p>
          <label v-if="r.step === 'verify'" class="block"
            >核对学校名单后填写任期最后一天（北京时间）<input
              class="input-base"
              type="date"
              v-model="dates[r.id]"
          /></label>
          <p v-if="r.step === 'verify' && r.blockId" class="text-danger">
            通过后，前任负责人的社团授权立即失效。
          </p>
          <button
            class="btn-primary"
            :disabled="busy || (r.step === 'verify' && !dates[r.id])"
            @click="submit('approve', r.id)"
          >
            确认通过
          </button>
          <input
            v-model.trim="reasons[r.id]"
            class="input-base"
            maxlength="300"
            placeholder="驳回时填写原因"
          />
          <button
            class="btn-secondary"
            :disabled="busy || !reasons[r.id]"
            @click="submit('decline', r.id, reasons[r.id])"
          >
            驳回
          </button>
        </article>
        <details class="space-y-3">
          <summary>学校社团目录与撤权</summary>
          <input
            class="input-base"
            placeholder="学校登记的社团名称"
            maxlength="40"
            v-model.trim="name"
          />
          <button
            class="btn-secondary"
            :disabled="!name || busy"
            @click="submit('register', '', name)"
          >
            添加社团
          </button>
          <div
            v-for="d in data.directory"
            :key="d.id"
            class="flex justify-between gap-3"
          >
            <span>{{ d.name }}</span
            ><button
              class="text-danger shrink-0"
              :disabled="busy"
              @click="submit('revoke', d.id)"
            >
              撤销任期
            </button>
          </div>
        </details>
      </section>
    </template>
  </div>
</template>
