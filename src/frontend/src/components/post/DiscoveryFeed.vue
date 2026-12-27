<script setup lang="ts">
import VerifiedMark from "../user/VerifiedMark.vue";
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import UserAvatar from "../user/UserAvatar.vue";
import AppSvgIcon from "../layout/AppSvgIcon.vue";
import type { RecommendItem } from "../../types";
import { extractImageUrls } from "../../utils/markdownImages";

const props = defineProps<{ items: RecommendItem[] }>();
const container = ref<HTMLElement>();
const count = ref(2);
const observer = new ResizeObserver(([entry]) => {
  const width = entry.contentRect.width;
  count.value = width >= 840 ? 4 : width >= 600 ? 3 : 2;
});
onMounted(() => observer.observe(container.value!));
onBeforeUnmount(() => observer.disconnect());

const labels = {
  post: "帖子",
  confession: "匿名留言",
  timeline: "校园档案",
  vote: "投票",
};
function preview(item: RecommendItem) {
  const data = item.data;
  const body = ("content" in data ? data.content : data.description) || "";
  const title = "title" in data ? data.title : "";
  const text = body.replace(/!\[[^\]]*\]\([^)]*\)|<[^>]*>/g, " ").trim();
  return {
    item,
    author:
      item.type === "post"
        ? (item.data.authorVisible && item.data.author?.username) || "匿名用户"
        : labels[item.type],
    verifiedRole: item.type === "post" && item.data.authorVisible ? item.data.author?.verifiedRole : null,
    avatar: item.type === "post" && item.data.authorVisible ? item.data.author?.avatar : undefined,
    image:
      item.type === "post"
        ? extractImageUrls(body).find((url) => url.startsWith("/api/image?"))
        : "",
    title: (item.type==="post" && item.data.isAgent ? "AI 助手 · " : "") + (title || text || labels[item.type]),
    cover: title && text ? text : labels[item.type],
  };
}
// 追加分页时保持已有卡片所在列，避免 CSS 分栏重新平衡造成跳动。
const columns = computed(() => {
  const groups = Array.from(
    { length: count.value },
    (): (ReturnType<typeof preview> & { ratio: number })[] => [],
  );
  const heights = groups.map(() => 0);
  props.items.forEach((item, index) => {
    const column = heights.indexOf(Math.min(...heights));
    const card = preview(item);
    const ratio = card.image ? [1.32, 0.91, 1.15, 1.04][index % 4] : 1;
    groups[column].push({ ...card, ratio });
    heights[column] += ratio + 0.4;
  });
  return groups;
});
</script>

<template>
  <div ref="container" class="flex gap-2 bg-canvas-soft p-2 md:gap-4 md:bg-canvas md:p-4">
    <div
      v-for="(column, i) in columns"
      :key="i"
      class="min-w-0 flex-1 space-y-2 sm:space-y-3"
    >
      <RouterLink
        v-for="card in column"
        :key="card.item.type + card.item.id"
        :data-tour-post="card.item.type === 'post' ? card.item.id : undefined"
        :to="{ name: card.item.type + '-detail', params: { id: card.item.id } }"
        class="block overflow-hidden rounded-xl bg-canvas hover:bg-hover focus-visible:ring-2"
      >
        <div class="relative flex items-center overflow-hidden bg-accent-soft p-4 md:rounded-xl"
          :style="{ aspectRatio: 1 / card.ratio }">
          <span class="line-clamp-4 break-words text-base font-bold leading-snug text-ink md:text-xl">
            {{ card.cover }}
          </span>
          <img v-if="card.image"
            :src="card.image.startsWith('/api/image?key=photos%2F') ? card.image + '&size=small' : card.image"
            alt="" loading="lazy" decoding="async"
            class="absolute inset-0 h-full w-full bg-canvas-soft object-cover"
            @error="($event.target as HTMLImageElement).hidden = true"
          />
        </div>
        <div class="p-2 [overflow-wrap:anywhere]">
          <h2 class="line-clamp-2 text-sm font-semibold leading-snug text-ink md:text-base">
            {{ card.title }}
          </h2>
          <div class="mt-2 flex items-center gap-1 text-xs text-ink-secondary">
            <UserAvatar :src="card.avatar" :name="card.author" size="xs" />
            <span class="min-w-0 truncate">{{ card.author }}</span>
            <VerifiedMark :role="card.verifiedRole" />
            <AppSvgIcon name="heart" :size="17" class="ml-auto shrink-0" />
            <span :aria-label="card.item.data.likeCount + ' 赞'">{{ card.item.data.likeCount }}</span>
          </div>
        </div>
      </RouterLink>
    </div>
  </div>
</template>
