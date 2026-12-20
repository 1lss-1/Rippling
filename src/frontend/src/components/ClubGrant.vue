<script setup lang="ts">
import { ref } from "vue";
import { apiPost } from "../api/client";
import { showToast } from "../utils/toast";
const blockId = ref(""),
  leader = ref(""),
  expires = ref(""),
  busy = ref(false);
async function save(revoke: boolean) {
  if (busy.value) return;
  busy.value = true;
  try {
    await apiPost("/api/campus/club", {
      blockId: blockId.value,
      leader: leader.value,
      expires: expires.value,
      revoke,
    });
    showToast(revoke ? "已处理撤销请求" : "已授予本吧批注权限", "success");
  } catch {
    /* API 提示 */
  } finally {
    busy.value = false;
  }
}
</script>
<template>
  <details class="space-y-2">
    <summary>社团任期管理</summary>
    <p class="text-xs text-ink-muted">
      核对学校任职记录和现任吧主后授权。到期日按北京时间计算。换届后须重新授权。
    </p>
    <input v-model.trim="blockId" class="input-base" placeholder="吧 ID" />
    <input
      v-model.trim="leader"
      class="input-base"
      placeholder="现任吧主账号 ID"
    />
    <label
      >任期最后一天<input v-model="expires" class="input-base" type="date"
    /></label>
    <div class="flex gap-2">
      <button
        class="btn-primary"
        :disabled="!blockId || !leader || !expires || busy"
        @click="save(false)"
      >
        确认授权
      </button>
      <button
        class="btn-secondary"
        :disabled="!blockId || !leader || busy"
        @click="save(true)"
      >
        撤销
      </button>
    </div>
  </details>
</template>
