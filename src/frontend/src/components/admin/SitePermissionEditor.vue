<!--
  站点权限编辑弹窗（管理面板 — 用户管理）

  背景：
    后端 user_profile.permissions 是一个 BigInt 位掩码（0-38 位，十进制字符串传输）。
    旧版弹窗只让站长手填十进制数，算错一位就会多给/少给权限，
    因此这里改为「分组开关 + 可选的高级十进制输入」：
      - 开关是唯一常用入口，实时算出提交值；
      - 高级模式保留直接输入十进制掩码的能力（兼容旧习惯）；
      - 提交前展示将新增 / 将移除的权限 diff；
      - 禁止移除自己的「进入管理面板」权限，避免把自己锁在面板外。

  对外只负责产出十进制字符串，保存仍由父组件调用 /api/admin/user/permissions。
-->
<script setup lang="ts">
import { computed, ref, watch } from "vue";
import AppDialog from "../common/AppDialog.vue";
import AppSwitch from "../common/AppSwitch.vue";
import AppSvgIcon from "../layout/AppSvgIcon.vue";
import {
  ALL_SITE_PERMISSION_MASK,
  PERM_ACCESS_ADMIN_PANEL,
  SITE_PERMISSION_GROUPS,
  hasPermission,
  toPermissionsBigInt,
} from "../../utils/permission";

const props = withDefaults(
  defineProps<{
    /** 打开状态（支持 v-model:open） */
    open: boolean;
    /** 目标用户名（仅用于标题） */
    username: string;
    /** 目标用户当前权限掩码（后端返回的十进制字符串） */
    permissions: string;
    /** 是否正在保存（禁用交互） */
    saving?: boolean;
    /** 目标用户是否就是当前登录用户（自己） */
    isSelf?: boolean;
  }>(),
  {
    saving: false,
    isSelf: false,
  }
);

const emit = defineEmits<{
  "update:open": [value: boolean];
  save: [permissions: string];
}>();

/** 自己必须保留的位：管理面板入口 */
const protectedBits = [15, 17, 18];
const MASK_ADMIN_PANEL = 1n << BigInt(PERM_ACCESS_ADMIN_PANEL);

/** 当前编辑中的掩码（唯一数据源） */
const mask = ref(0n);
/** 是否展开高级十进制输入 */
const advanced = ref(false);
const advancedText = ref("");
const advancedError = ref("");

/** 打开时以目标用户当前值为起点 */
watch(
  () => props.open,
  (open) => {
    if (!open) return;
    mask.value = toPermissionsBigInt(props.permissions);
    if (mask.value !== ALL_SITE_PERMISSION_MASK) {
      for (const bit of protectedBits) mask.value &= ~(1n << BigInt(bit));
    }
    advanced.value = false;
    advancedText.value = mask.value.toString();
    advancedError.value = "";
  },
  { immediate: true }
);

const originalMask = computed(() => toPermissionsBigInt(props.permissions));

const decimal = computed(() => mask.value.toString());

const enabledCount = computed(() => {
  let count = 0;
  for (const group of SITE_PERMISSION_GROUPS) {
    for (const item of group.items) {
      if (hasPermission(mask.value, item.bit)) count += 1;
    }
  }
  return count;
});

const hasChanges = computed(() => mask.value !== originalMask.value);

const diff = computed(() => {
  const added: string[] = [];
  const removed: string[] = [];
  for (const group of SITE_PERMISSION_GROUPS) {
    for (const item of group.items) {
      const now = hasPermission(mask.value, item.bit);
      const before = hasPermission(originalMask.value, item.bit);
      if (now && !before) added.push(item.label);
      else if (!now && before) removed.push(item.label);
    }
  }
  return { added, removed };
});

/** 超出 0-38 位：多出的位不仅无效，还会让超级管理员判定（整值相等）失效 */
const overRange = computed(() => mask.value > ALL_SITE_PERMISSION_MASK);

/** 自己且移除了管理面板入口 → 禁止保存 */
const selfLocked = computed(
  () => props.isSelf && (mask.value & MASK_ADMIN_PANEL) !== MASK_ADMIN_PANEL
);

const canSubmit = computed(
  () =>
    hasChanges.value &&
    !selfLocked.value &&
    !overRange.value &&
    (!props.isSelf || mask.value === ALL_SITE_PERMISSION_MASK) &&
    (mask.value === ALL_SITE_PERMISSION_MASK || !protectedBits.some(bit => mask.value & (1n << BigInt(bit)))) &&
    !advancedError.value &&
    !props.saving
);

function toggle(bit: number, on: boolean): void {
  const bitMask = 1n << BigInt(bit);
  mask.value = on ? mask.value | bitMask : mask.value & ~bitMask;
  if (advanced.value) advancedText.value = mask.value.toString();
  advancedError.value = "";
}

function isSelfAdminBit(bit: number): boolean {
  return props.isSelf && bit === PERM_ACCESS_ADMIN_PANEL;
}

/**
 * 自己的管理面板位：只锁「已勾选 → 取消」，
 * 若是高级输入把它去掉了，仍允许用开关重新勾回来。
 */
function isLockedSwitch(bit: number): boolean {
  return props.isSelf || protectedBits.includes(bit) || (isSelfAdminBit(bit) && hasPermission(mask.value, bit));
}

function openAdvanced(): void {
  advanced.value = true;
  advancedText.value = mask.value.toString();
  advancedError.value = "";
}

function closeAdvanced(): void {
  advanced.value = false;
  advancedError.value = "";
}

function onAdvancedInput(event: Event): void {
  // 直接从输入框取值：避免依赖 v-model 的更新时序
  const el = event.target as HTMLInputElement | null;
  const raw = (el?.value ?? "").trim();
  if (raw === "") {
    advancedError.value = "请输入十进制权限掩码";
    return;
  }
  if (!/^\d+$/.test(raw)) {
    advancedError.value = "只能填 0-9 组成的十进制整数";
    return;
  }
  const next = BigInt(raw);
  if (next > ALL_SITE_PERMISSION_MASK) {
    advancedError.value = "只使用 0-38 位，最大值为 549755813887";
    return;
  }
  advancedError.value = "";
  mask.value = next;
}

function submit(): void {
  if (!canSubmit.value) return;
  emit("save", decimal.value);
}
</script>

<template>
  <AppDialog
    :open="open"
    :title="`修改权限 · ${username}`"
    description="选择角色后可核对权限。数据库、归档和账号管理只向超级管理员开放。"
    size="lg"
    :dismissible="!saving"
    @update:open="emit('update:open', $event)"
  >
    <div class="space-y-4">
      <div v-if="!isSelf" class="flex flex-wrap gap-2">
        <button v-for="role in [{label:'学生', value:'498022759999'},{label:'内容管理员',value:'549755387903'},{label:'超级管理员',value:ALL_SITE_PERMISSION_MASK.toString()}]"
          :key="role.value" type="button" class="rounded-full border border-strong px-3 py-2 text-sm font-bold"
          :class="decimal===role.value ? 'bg-primary text-white' : ''"
          @click="mask=BigInt(role.value);closeAdvanced()">{{ role.label }}</button>
      </div>
      <p v-if="decimal===ALL_SITE_PERMISSION_MASK.toString()" class="text-sm text-danger">超级管理员拥有完整权限，包括数据库访问和账号管理。</p>
      <p v-else-if="protectedBits.some(bit => mask & (1n << BigInt(bit)))" class="text-sm text-danger">请选择完整的超级管理员角色，或重新选择普通角色。</p>
      <div
        class="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-lg bg-hover px-3 py-2"
      >
        <span class="text-xs text-ink-soft">
          已授予
          <span class="font-medium tabular-nums text-ink">{{ enabledCount }}</span>
          / 39 项
        </span>
        <span class="flex items-baseline gap-1.5 text-xs text-ink-muted">
          提交值
          <code class="font-mono text-ink">{{ decimal }}</code>
        </span>
      </div>

      <p
        v-if="isSelf"
        class="rounded-lg bg-hover px-3 py-2 text-xs leading-relaxed text-ink-soft"
      >
        不能修改自己的超级管理员权限。
      </p>

      <!-- 分组开关 -->
      <section
        v-for="group in SITE_PERMISSION_GROUPS"
        :key="group.key"
        class="space-y-1.5"
      >
        <h3 class="text-xs font-medium text-ink-muted">{{ group.label }}</h3>
        <div class="divide-y divide-subtle overflow-hidden rounded-lg border border-subtle">
          <div
            v-for="item in group.items"
            :key="item.bit"
            class="flex items-start justify-between gap-3 px-3 py-2.5"
          >
            <label
              :for="`site-perm-${item.bit}`"
              class="min-w-0 flex-1 cursor-pointer select-none"
            >
              <span class="block text-sm leading-5 text-ink">{{ item.label }}</span>
              <span
                v-if="item.hint"
                class="mt-0.5 block text-xs leading-relaxed text-ink-muted"
              >
                {{ item.hint }}
              </span>
              <span
                v-if="isSelfAdminBit(item.bit)"
                class="mt-0.5 block text-xs leading-relaxed text-danger"
              >
                不能关闭自己的管理面板权限
              </span>
            </label>
            <AppSwitch
              :id="`site-perm-${item.bit}`"
              :model-value="hasPermission(mask, item.bit)"
              :disabled="saving || isLockedSwitch(item.bit)"
              :aria-label="item.label"
              @update:model-value="toggle(item.bit, $event)"
            />
          </div>
        </div>
      </section>

      <!-- 高级：直接输入十进制（兼容旧习惯） -->
      <div class="overflow-hidden rounded-lg border border-subtle">
        <button
          type="button"
          class="flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left hover:bg-hover pressable"
          :aria-expanded="advanced"
          @click="advanced ? closeAdvanced() : openAdvanced()"
        >
          <span class="text-xs font-medium text-ink">高级：直接输入十进制掩码</span>
          <AppSvgIcon
            :name="advanced ? 'chevronUp' : 'chevronDown'"
            :size="14"
            class="shrink-0 text-ink-muted"
          />
        </button>

        <div v-if="advanced" class="border-t border-subtle px-3 py-3">
          <label for="site-perm-decimal" class="sr-only">十进制权限掩码</label>
          <input
            id="site-perm-decimal"
            v-model="advancedText"
            type="text"
            inputmode="numeric"
            autocomplete="off"
            spellcheck="false"
            class="input-base font-mono"
            placeholder="例如 549755813887"
            @input="onAdvancedInput"
            @keyup.enter="submit"
          />
          <p class="mt-1.5 text-xs leading-relaxed text-ink-muted">
            只使用 0-38 位（最大 549755813887）。整值会覆盖原权限，缺的位等同于移除。
          </p>
          <p v-if="advancedError" class="mt-1 text-xs text-danger">
            {{ advancedError }}
          </p>
        </div>
      </div>

      <!-- 变更预览 -->
      <div
        v-if="hasChanges || selfLocked || overRange"
        class="space-y-1 rounded-lg bg-hover px-3 py-2 text-xs leading-relaxed"
      >
        <p v-if="diff.added.length" class="text-primary">
          将新增：{{ diff.added.join("、") }}
        </p>
        <p v-if="diff.removed.length" class="text-danger">
          将移除：{{ diff.removed.join("、") }}
        </p>
        <p v-if="selfLocked" class="text-danger">
          不能移除自己的「进入管理面板」权限，请重新勾选后再保存。
        </p>
        <p v-if="overRange" class="text-danger">
           权限值超出 0-38 位范围，请修正后再保存。
        </p>
      </div>
    </div>

    <template #footer>
      <div class="flex gap-2.5">
        <button
          type="button"
          class="btn-secondary flex-1"
          :disabled="saving"
          @click="emit('update:open', false)"
        >
          取消
        </button>
        <button
          type="button"
          class="btn-primary flex-1"
          :disabled="!canSubmit"
          @click="submit"
        >
          {{ saving ? "保存中…" : "保存权限" }}
        </button>
      </div>
    </template>
  </AppDialog>
</template>
