<script setup lang="ts">
import {reading} from '../../stores/reading'
const revealed=ref('')
import ImageLightbox from "../common/ImageLightbox.vue";
import FollowButton from "../user/FollowButton.vue";
import { getFollowStatus } from "../../api/follow";
import VerifiedMark from "../user/VerifiedMark.vue";
import { apiPost } from "../../api/client";
import { toggleLike } from "../../api/like";
import { useAuthStore } from "../../stores/auth";
import { computed, ref } from "vue";
import { useRouter } from "vue-router";
import AppSvgIcon from "../layout/AppSvgIcon.vue";
import PostImageStrip from "./PostImageStrip.vue";
import AppDropdown from "../common/AppDropdown.vue";
import UserAvatar from "../user/UserAvatar.vue";
import { extractImageUrls, hasTextBesidesImages } from "../../utils/markdownImages";
import { formatRelativeTime, formatNumber } from "../../utils/format";
import { showToast } from "../../utils/toast";
import type { PostAuthor } from "../../types";

/** 卡片所需的帖子数据结构（PostInfo / RecommendPostData 均兼容） */
interface PostCardData {
  isAgent?: boolean;
  id: string;
  title: string | null;
  content: string;
  /** 匿名时为 null */
  author?: PostAuthor | null;
  createdAt: string;
  likeCount?: number;
  commentCount?: number;
  isPinned?: boolean;
  liked?: boolean;
  saved?: boolean;
  authorVisible?: boolean;
}

const props = defineProps<{ post: PostCardData }>();

const router = useRouter();

const isAnonymous = computed(() => !props.post.author || props.post.authorVisible === false);
const authorName = computed(() => isAnonymous.value ? "匿名用户" : props.post.author!.username);

const authorProfileLink = computed(() => {
  const author = props.post.author;
  return !isAnonymous.value && author?.id
    ? { name: "user-profile" as const, params: { id: author.id } }
    : null;
});

const preview = computed(() => {
  const plain = props.post.content
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`([^`]*)`/g, "$1")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/^#{1,6} +/gm, "").replace(/\*\*/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return plain;
});

const photoIndex = ref(-1);
const following = ref<boolean | null>(null);
async function openPhoto(_: string, index: number) {
  photoIndex.value = index;
  const id = props.post.author?.id;
  if (!id || isAnonymous.value || !auth.userId || auth.userId === id || following.value !== null) return;
  try {
    following.value = (await getFollowStatus(id)).following;
  } catch {
    // Keep the gallery usable without follow status.
  }
}
const imageUrls = computed(() => extractImageUrls(props.post.content));
const hasText = computed(() => hasTextBesidesImages(props.post.content));

function openDetail(): void {
  void router.push({ name: "post-detail", params: { id: props.post.id } });
}

async function copyShareLink(): Promise<void> {
  const url = `${window.location.origin}/post/${props.post.id}`;
  try {
    await navigator.clipboard.writeText(url);
    showToast("帖子链接已复制", "success");
  } catch {
    showToast("复制失败，请手动复制地址栏链接", "error");
  }
}
const auth = useAuthStore();
const pending = ref(false);
const liked = ref(props.post.liked);
const count = ref(props.post.likeCount ?? 0);
const saved = ref(props.post.saved);
const long = computed(() => preview.value.length > 140 || preview.value.split("\n").length > 6);

async function react(action: "like" | "save") {
  if (pending.value) return;
  if (!auth.isLoggedIn) return showToast("请先登录", "info");
  pending.value = true;
  try {
    if (action === "like") {
      const result = await toggleLike("post", props.post.id);
      liked.value = result.liked;
      count.value = result.likeCount;
    } else {
      await apiPost("/api/campus/post", { id: props.post.id, action: saved.value ? "unsave" : "save" });
      saved.value = !saved.value;
      showToast(saved.value ? "已加入我的收藏" : "已取消收藏", "success");
    }
  } catch {
    // 请求层提示错误，保留原状态。
  } finally {
    pending.value = false;
  }
}
</script>


<template>
  <article :data-tour-post="post.id" class="feed-row-interactive discussion" role="link" aria-label="打开帖子"
    tabindex="0" @click="openDetail" @keydown.enter.self="openDetail">
    <RouterLink v-if="authorProfileLink" :to="authorProfileLink" :aria-label="authorName" @click.stop>
      <UserAvatar :src="post.author?.avatar" :name="authorName" size="lg" />
    </RouterLink>
    <UserAvatar v-else :name="authorName" anonymous size="lg" />
    <div class="min-w-0">
      <div class="post-byline">
        <RouterLink v-if="authorProfileLink" :to="authorProfileLink" class="truncate hover:underline" @click.stop>{{ authorName }}</RouterLink>
        <span v-else>{{ authorName }}</span>
        <VerifiedMark v-if="!isAnonymous" :role="post.author?.verifiedRole" />
        <AppSvgIcon v-if="post.isPinned" name="pin" :size="14" aria-label="置顶" />
        <time :datetime="post.createdAt">· {{ formatRelativeTime(post.createdAt).replace(/ /g, '') }}</time>
        <div class="ml-auto -mr-1 shrink-0" @click.stop>
          <AppDropdown trigger-label="帖子选项"
            :items="[
              { key: 'detail', label: '查看帖子与回复', icon: 'comment' },
              { key: 'share', label: '复制链接', icon: 'link' },
              { key: 'report', label: '举报帖子', icon: 'alertTriangle' },
            ]"
            @select="key => key === 'detail' ? openDetail() : key === 'report'
              ? router.push({path:'/ticket/create',query:{type:'report',targetType:'post',targetId:post.id}}) : copyShareLink()" />
        </div>
      </div>
      <span v-if="post.isAgent" class="text-xs font-semibold text-primary">AI 助手</span>
      <h3 v-if="post.title && post.title !== preview" class="font-semibold">{{ post.title }}</h3>
      <p :style="{fontSize:reading.size+'px'}" v-if="hasText" class="whitespace-pre-wrap" :class="{'line-clamp-6': long}">{{ preview.slice(0, 500) }}</p>
      <span v-if="long" class="text-primary">显示更多</span>
      <button v-if="imageUrls.length && reading.tapImages && revealed!==post.id" class="my-2 flex w-full items-center justify-center gap-2 rounded-xl border border-subtle py-4 text-sm text-ink-secondary" @click.stop="revealed=post.id">
        <AppSvgIcon name="image" :size="18"/>点击加载 {{imageUrls.length}} 张图片
      </button>
      <PostImageStrip v-else wide :urls="imageUrls" @open="openPhoto" />
      <div class="post-actions">
        <button aria-label="查看回复" @click.stop="openDetail"><AppSvgIcon name="comment" :size="18" />{{ post.commentCount ? formatNumber(post.commentCount) : '' }}</button>
        <button aria-label="点赞" :aria-pressed="!!liked" :disabled="pending" @click.stop="react('like')">
          <AppSvgIcon name="heart" :size="18" />{{ count ? formatNumber(count) : '' }}
        </button>
        <button v-if="saved !== undefined" aria-label="收藏" :aria-pressed="saved" :disabled="pending" @click.stop="react('save')">
          <AppSvgIcon name="bookmark" :size="18" />
        </button>
        <button aria-label="分享链接" @click.stop="copyShareLink"><AppSvgIcon name="share" :size="18" /></button>
      </div>
    </div>
  </article>
  <ImageLightbox v-if="photoIndex >= 0" open :urls="imageUrls" v-model:index="photoIndex"
    :author="authorName" :avatar="isAnonymous ? null : post.author?.avatar" :caption="preview || post.title || ''"
    :likes="count" :liked="liked" :saved="saved" :replies="post.commentCount"
    @close="photoIndex = -1" @reply="photoIndex = -1; openDetail()" @share="copyShareLink"
    @like="react('like')" @save="react('save')">
    <FollowButton v-if="following !== null && post.author?.id" :user-id="post.author.id"
      :following="following" @change="following = $event" />
  </ImageLightbox>
</template>
