<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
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
  confession: "表白墙",
  timeline: "大事记",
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
    image:
      item.type === "post"
        ? extractImageUrls(body).find((url) => url.startsWith("/api/image?"))
        : "",
    title: title || text || labels[item.type],
    summary: title ? text : "",
  };
}
// 追加分页时保持已有卡片所在列，避免 CSS 分栏重新平衡造成跳动。
const columns = computed(() => {
  const groups = Array.from(
    { length: count.value },
    (): ReturnType<typeof preview>[] => [],
  );
  props.items.forEach((item, index) =>
    groups[index % count.value].push(preview(item)),
  );
  return groups;
});
</script>

<template>
  <div ref="container" class="flex gap-2 bg-canvas-soft p-2 sm:gap-3 sm:p-3">
    <div
      v-for="(column, i) in columns"
      :key="i"
      class="min-w-0 flex-1 space-y-2 sm:space-y-3"
    >
      <RouterLink
        v-for="card in column"
        :key="card.item.type + card.item.id"
        :to="{ name: card.item.type + '-detail', params: { id: card.item.id } }"
        class="block overflow-hidden rounded-2xl border border-subtle bg-canvas hover:border-primary focus-visible:ring-2"
      >
        <img
          v-if="card.image"
          :src="
            card.image.startsWith('/api/image?key=photos%2F')
              ? card.image + '&size=small'
              : card.image
          "
          alt=""
          loading="lazy"
          decoding="async"
          class="aspect-[4/3] w-full object-cover"
          @error="($event.target as HTMLImageElement).hidden = true"
        />
        <div class="space-y-2 p-3 [overflow-wrap:anywhere]">
          <h2 class="line-clamp-3 text-sm font-semibold leading-snug text-ink">
            {{ card.title }}
          </h2>
          <p
            v-if="card.summary && !card.image"
            class="line-clamp-3 text-xs leading-relaxed text-ink-secondary"
          >
            {{ card.summary }}
          </p>
          <div
            class="flex flex-wrap items-center justify-between gap-1 text-xs text-ink-muted"
          >
            <span class="truncate">{{ card.author }}</span>
            <span class="text-primary">{{ card.item.data.likeCount }} 赞</span>
          </div>
        </div>
      </RouterLink>
    </div>
  </div>
</template>
