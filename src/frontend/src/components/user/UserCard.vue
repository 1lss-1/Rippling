<script setup lang="ts">
import {useSeason} from '../../stores/season'
const season = useSeason()
import Scenery from '../season/Scenery.vue'
import CoverEditor from "./CoverEditor.vue";
import { computed } from "vue";
import { useRouter } from "vue-router";
import VerifiedMark from "./VerifiedMark.vue";
import FollowButton from "./FollowButton.vue";
import UserAvatar from "./UserAvatar.vue";
import AppSvgIcon from "../layout/AppSvgIcon.vue";
import { showToast } from "../../utils/toast";
import type { UserPublicProfile } from "../../types";

const props = defineProps<{ profile: UserPublicProfile; isSelf: boolean }>();
const emit = defineEmits<{ "cover":[url:string|null]; "follow-change": [next: boolean] }>();
const router = useRouter();
const joined = computed(() => {
  const date = new Date(props.profile.createdAt);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleDateString("zh-CN", {
    year: "numeric", month: "long", timeZone: "Asia/Shanghai",
  });
});

async function shareProfile() {
  const path = router.resolve({ name: "user-profile", params: { id: props.profile.userId } });
  const url = new URL(path.href, location.href).href;
  try {
    if (navigator.share) {
      await navigator.share({ title: props.profile.username, url });
      return;
    }
    await navigator.clipboard.writeText(url);
    showToast("主页链接已复制", "success");
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") return;
    showToast("无法分享，请稍后重试", "error");
  }
}
</script>

<template>
  <section class="profile-card border-b border-subtle bg-canvas" aria-label="个人资料">
    <div class="cover relative" :style="profile.coverUrl?{backgroundImage:'none'}:{}">
      <img v-if="profile.coverUrl" :src="profile.coverUrl" class="w-full h-full object-cover" alt="主页封面"/>
      <Scenery v-else-if="isSelf && season.active" :card="season.active"/>
      <CoverEditor v-if="isSelf" :key="profile.userId" :current="profile.coverUrl" @saved="emit('cover',$event)" />
    </div>
    <div class="px-4 pb-4">
      <div class="flex items-start justify-between">
        <UserAvatar class="portrait" :src="profile.avatar" :name="profile.username"
          :name-color="profile.nameColor" size="2xl" />
        <button v-if="!isSelf" class="mt-3 grid h-9 w-9 place-items-center rounded-full border border-strong hover:bg-hover"
          type="button" aria-label="分享主页" @click="shareProfile">
          <AppSvgIcon name="share" :size="19" />
        </button>
      </div>
      <div class="mt-3 flex items-center gap-1">
        <h1 class="min-w-0 break-words text-xl font-bold leading-tight"
          :style="{color: profile.nameColor || undefined}">{{ profile.username }}</h1>
        <VerifiedMark :role="profile.verifiedRole" />
      </div>
      <div class="mt-0.5 flex flex-wrap items-center gap-2 text-[15px] text-ink-muted">
        <span class="break-all">@{{ profile.username }}</span>
        <span v-if="profile.grade" class="tag-pill-accent">{{ profile.grade }}</span>
        <span v-if="profile.badge" class="tag-pill">{{ profile.badge }}</span>
      </div>
      <p v-if="profile.signature" class="mt-4 whitespace-pre-wrap break-words text-[15px] leading-[1.5]">{{ profile.signature }}</p>
      <div v-if="joined" class="mt-3 flex items-center gap-1.5 text-sm text-ink-muted">
        <AppSvgIcon name="calendar" :size="16" />
        <time :datetime="profile.createdAt">{{ joined }}加入</time>
      </div>
      <div class="mt-3 flex flex-wrap gap-x-5 text-sm text-ink-muted">
        <RouterLink :to="{ name: 'user-following', params: { id: profile.userId } }" class="hover:underline">
          <strong class="text-ink">{{ profile.followingCount }}</strong> 正在关注
        </RouterLink>
        <RouterLink :to="{ name: 'user-followers', params: { id: profile.userId } }" class="hover:underline">
          <strong class="text-ink">{{ profile.followerCount }}</strong> 关注者
        </RouterLink>
      </div>
      <div class="profile-actions mt-3 grid grid-cols-2 gap-2">
        <button v-if="isSelf" class="border border-strong hover:bg-hover" type="button" aria-label="分享主页" @click="shareProfile">分享</button>
        <slot name="actions">
          <RouterLink v-if="!isSelf" :to="{ name: 'message-chat', params: { peerId: profile.userId } }"
            class="border border-strong hover:bg-hover">私信</RouterLink>
          <FollowButton v-if="!isSelf" :user-id="profile.userId" :following="profile.isFollowedByMe"
            @change="emit('follow-change', $event)" />
        </slot>
      </div>
    </div>
  </section>
</template>

<style scoped>
.cover { aspect-ratio: 3 / 1; background: #91b9d8 url("../../assets/profile-bay.svg") center/cover; }
.profile-card .portrait {
  position:relative; width: 21%; height: auto; aspect-ratio: 1; margin-top: -10%;
  box-shadow: 0 0 0 4px var(--bg-canvas); background-color: var(--bg-canvas-soft);
  font-size: clamp(24px, 6vw, 38px);
}
.profile-actions > :deep(*) {
  display: flex; align-items: center; justify-content: center;
  border-radius: 999px; min-height: 40px; font-size: 15px; font-weight: 700;
}
.profile-actions > :deep(button[aria-pressed="false"]) {
  color: var(--bg-canvas); background: var(--text-primary);
}
</style>
