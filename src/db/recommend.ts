import { verificationColumn, type VerifiedRole } from "./verification";
/**
 * 推荐流数据访问层
 *
 * 推荐流从多个内容源聚合内容，按评分公式排序后返回。
 *
 * 评分公式：
 *   score = like*w1 + comment*w2 + follow*w3 + block*w4 + time_decay*w5 + random*w6 + type_bonus
 *
 * 权重与各类型基础分**都从站点配置读**（D1 的 site_config，没有就回落到下面的默认值）。
 * 以前这里写死成 DEFAULT_WEIGHTS，管理面板里改了权重推荐流根本不看 —— 已修。
 *
 * random 使用基于内容 ID 的稳定 hash（避免游标分页重复/漏掉）。
 *
 * 内容源：
 *   - 顶级帖子（parentId IS NULL）
 *   - 表白墙（匿名，不可置顶）
 *   - 大事记（status = 'approved'）
 *   - 投票
 *
 * 游标分页：ORDER BY score DESC, id ASC；WHERE (score < lastScore) OR (score = lastScore AND id > lastId)
 */

import type { CurrentUser } from "../utils/permission";
import { can } from "../utils/permission";
import { readScope } from "./readScope";
import { PERM_VIEW_ANONYMOUS_IDENTITY } from "../shared/permissions";
import { nowISO } from "../utils/time";
import { getSiteConfig } from "./siteConfig";
import { computeNameColor, loadNameColors, type UserLevel } from "../utils/userLevel";

// ============================================================
//  配置常量
// ============================================================

/** 推荐流默认每页条数 */
const PAGE_SIZE = 50;

/**
 * 每类内容源最多拉取的候选条数
 *
 * 评分和权限过滤都在内存里做，所以必须先框定候选池：超过这个数的老内容不会
 * 出现在推荐流里（想全部参与就得把评分下推到 SQL，见 docs/recommend.md）。
 */
const FETCH_LIMIT = 300;

/** 各类型基础分默认值（表白墙/大事记/投票天生比普通帖更值得被推荐） */
const DEFAULT_TYPE_BONUS: RecommendTypeBonus = {
  post: 0,
  confession: 5.0,
  timeline: 8.0,
  vote: 6.0,
};

/** 推荐权重（可在管理面板 → 站点配置 → 推荐流权重里改） */
export interface RecommendWeights {
  like: number;
  comment: number;
  follow: number;
  block: number;
  time: number;
  random: number;
}

/** 各类型基础分（可在管理面板里改；改大某个类型，它会更容易排在前面） */
export interface RecommendTypeBonus {
  post: number;
  confession: number;
  timeline: number;
  vote: number;
}

/** 默认权重（与 site.config.json 的 recommendWeights 一致） */
const DEFAULT_WEIGHTS: RecommendWeights = {
  like: 1.0,
  comment: 1.5,
  follow: 3.0,
  block: 2.0,
  time: 2.0,
  random: 0.5,
};

/** 权重 / 基础分的上限：防止手滑填个 1e9 把推荐流顶死 */
const WEIGHT_MAX = 1000;

/** 逐项取有效值，非法（NaN / 负数 / 非数字）回落到默认值 */
function normalizeWeights(raw: unknown): RecommendWeights {
  const result: RecommendWeights = { ...DEFAULT_WEIGHTS };
  if (!raw || typeof raw !== "object") return result;

  for (const key of Object.keys(DEFAULT_WEIGHTS) as (keyof RecommendWeights)[]) {
    const value = Number((raw as Record<string, unknown>)[key]);
    if (Number.isFinite(value) && value >= 0) {
      result[key] = Math.min(value, WEIGHT_MAX);
    }
  }
  return result;
}

/** 同上，处理各类型基础分 */
function normalizeTypeBonus(raw: unknown): RecommendTypeBonus {
  const result: RecommendTypeBonus = { ...DEFAULT_TYPE_BONUS };
  if (!raw || typeof raw !== "object") return result;

  for (const key of Object.keys(DEFAULT_TYPE_BONUS) as (keyof RecommendTypeBonus)[]) {
    const value = Number((raw as Record<string, unknown>)[key]);
    if (Number.isFinite(value) && value >= 0) {
      result[key] = Math.min(value, WEIGHT_MAX);
    }
  }
  return result;
}

// ============================================================
//  返回类型
// ============================================================

/** 推荐流中的单个内容项 */
export interface RecommendItem {
  type: "post" | "confession" | "timeline" | "vote";
  id: string;
  score: number;
  data: Record<string, unknown>;
}

/** 推荐流查询结果 */
export interface RecommendResult {
  items: RecommendItem[];
  /** 下一页游标（items < limit 时为 null，表示没有更多） */
  nextCursor: { lastScore: number; lastId: string } | null;
}

/** 推荐流帖子数据中的作者摘要（匿名时为 null） */
export interface RecommendPostAuthor {
  id: string;
  username: string;
  nameColor: string | null;
  verifiedRole: VerifiedRole;
  badge: string | null;
  /** 头像 URL（user 表 image 字段，无头像为 null） */
  avatar: string | null;
}

// ============================================================
//  辅助函数
// ============================================================

/**
 * 稳定随机数（基于内容 ID 的 hash）
 *
 * 同一 ID 永远返回相同值，确保游标分页不会重复或漏掉内容。
 */
function stableRandom(id: string): number {
  let hash = 0;
  for (let i = 0; i < id.length; i++) {
    hash = (hash * 31 + id.charCodeAt(i)) % 1000000;
  }
  return hash / 1000000;
}

/**
 * 时间衰减因子
 *
 * time_decay = 1 / (1 + hours_since_created / 24)
 * 刚发布的内容得分接近 1.0，24 小时后约 0.5，48 小时后约 0.33。
 */
function timeDecay(createdAt: string): number {
  const hours = (Date.now() - new Date(createdAt).getTime()) / (1000 * 60 * 60);
  return 1 / (1 + hours / 24);
}

// ============================================================
//  主查询函数
// ============================================================

/**
 * 获取推荐流列表（带游标分页）
 *
 * @param db        - D1 数据库实例
 * @param user      - 当前用户（用于权限过滤和关注检查）
 * @param lastScore - 游标：上一页最后一条的 score（第一页不传）
 * @param lastId    - 游标：上一页最后一条的 id（第一页不传）
 * @param limit     - 每页条数（默认 50）
 * @param exclude   - 需要从列表里剔除的条目，键为 `${type}:${id}`
 *                    （首页置顶区已经展示过的内容，避免同一篇出现两次。
 *                    每一页都要剔除，否则第一页少一条、后面的游标会错位）
 * @returns 推荐内容列表（按 score 降序）
 */
export async function listRecommendations(
  db: D1Database,
  user: CurrentUser | null,
  lastScore?: number,
  lastId?: string,
  limit: number = PAGE_SIZE,
  exclude?: Set<string>,
  channel: "mixed" | "posts" | "following" = "mixed"
): Promise<RecommendResult> {
  // ----------------------------------------------------------
  //  1. 拉取各内容源的候选数据
  // ----------------------------------------------------------

  // 站点配置和候选数据一起取：权重/基础分以数据库为准（没有就用默认值）
  const scope = readScope(user,false);
  const following = channel === "following";
  const viewer = channel !== "mixed" && user?.id;
  // Keep manual promotions in the candidate pool without sorting the entire table.
  const priority = channel==="posts" ? `UNION SELECT postId FROM ly_announcement
    UNION SELECT postId FROM (SELECT postId FROM ly_distribution
      WHERE direction=1 AND expires>unixepoch() ORDER BY expires DESC LIMIT 30)` : "";
  const [posts, confessions, timelines, votes, siteConfig] = await Promise.all([
    // 顶级帖子（未删除、未归档）
    db
      .prepare(
        `WITH recent AS (SELECT id FROM post
          WHERE parentId IS NULL AND isDeleted=0 AND isArchived=0 AND ${scope.sql}
          ${following ? "AND authorVisible=1 AND authorId IN (SELECT followingId FROM follow WHERE followerId=?)" : ""}
          ORDER BY createdAt DESC LIMIT ?)
         SELECT id, isAgent, parentId, authorId, authorVisible, title, content, visibility, blockId, isPinned, createdAt
         ${channel==="posts" ? `, EXISTS(SELECT 1 FROM ly_announcement WHERE postId=post.id AND post.blockId IS NULL) AS notice,
           (SELECT direction FROM ly_distribution WHERE postId=post.id AND expires>unixepoch()) AS direction` : ""}
         ${viewer ? `, EXISTS(SELECT 1 FROM likes WHERE targetType='post' AND targetId=post.id AND userId=?) AS liked,
           EXISTS(SELECT 1 FROM ly_saved WHERE postId=post.id AND userId=?) AS saved` : ""}
         FROM post
         WHERE id IN (SELECT id FROM recent ${priority}) AND parentId IS NULL AND isDeleted=0 AND isArchived=0
          AND ${scope.sql}`
      )
      .bind(...scope.params, ...(following ? [user?.id ?? null] : []), FETCH_LIMIT, ...(viewer ? [viewer, viewer] : []), ...scope.params)
      .all<{
        id: string;
        direction?: number;
        notice?: number;
        liked?: number;
        saved?: number;
        parentId: string | null;
        authorId: string;
        isAgent:number;
        authorVisible: number;
        title: string | null;
        content: string;
        visibility: string;
        blockId: string | null;
        isPinned: number;
        createdAt: string;
      }>(),

    // 表白墙（未删除、未归档）
    channel === "mixed" ? db
      .prepare(
        `SELECT id, content, createdAt
         FROM confession
         WHERE isDeleted = 0 AND isArchived = 0
         ORDER BY createdAt DESC LIMIT ?`
      )
      .bind(FETCH_LIMIT)
      .all<{ id: string; content: string; createdAt: string }>() : { results: [] as never[] },

    // 大事记（approved + 未删除）
    channel === "mixed" ? db
      .prepare(
        `SELECT id, title, description, eventDate, submittedBy, createdAt
         FROM timeline_event
         WHERE status = 'approved' AND isArchived = 0
         ORDER BY eventDate DESC LIMIT ?`
      )
      .bind(FETCH_LIMIT)
      .all<{
        id: string;
        title: string;
        description: string;
        eventDate: string;
        submittedBy: string;
        createdAt: string;
      }>() : { results: [] as never[] },

    // 投票
    channel === "mixed" ? db
      .prepare(
        `SELECT id, title, description, endAt, isClosed, createdAt
         FROM vote
         ORDER BY createdAt DESC LIMIT ?`
      )
      .bind(FETCH_LIMIT)
      .all<{
        id: string;
        title: string;
        description: string | null;
        endAt: string;
        isClosed: number;
        createdAt: string;
      }>() : { results: [] as never[] },
    getSiteConfig(db),
  ]);

  // ----------------------------------------------------------
  //  2. 权限过滤
  // ----------------------------------------------------------

  // 帖子：过滤 visibility 和 block
  const filteredPosts = posts.results;

  // 表白墙、大事记、投票不需要额外过滤（已在 SQL 中处理）

  // ----------------------------------------------------------
  //  3. 批量查询聚合数据（点赞数、评论数、关注）
  // ----------------------------------------------------------

  const allPostIds = filteredPosts.map((p) => p.id);
  const allConfessionIds = confessions.results.map((c) => c.id);
  const allTimelineIds = timelines.results.map((t) => t.id);
  const allVoteIds = votes.results.map((v) => v.id);

  // 点赞数：按 targetType 分组查询
  const [likeCounts, commentCounts, followSet, authors] = await Promise.all([
    batchGetLikeCounts(db, [
      { type: "post", ids: allPostIds },
      { type: "confession", ids: allConfessionIds },
      { type: "timeline", ids: allTimelineIds },
      { type: "vote", ids: allVoteIds },
    ]),
    batchGetCommentCounts(db, allPostIds),
    batchGetFollowStatus(db, user?.id ?? null, filteredPosts.map((p) => p.authorId)),
    // 等级颜色配置加载一次后传入批量作者查询
    (async () => {
      const nameColors = await loadNameColors(db);
      return batchGetAuthors(db, filteredPosts.map((p) => p.authorId), nameColors);
    })(),
  ]);

  // 板块成员集合（用于 block 权重）
  const userBlocks = user ? await getUserBlockIds(db, user.id) : new Set<string>();

  // ----------------------------------------------------------
  //  4. 计算分数并合并
  // ----------------------------------------------------------

  const weights = normalizeWeights(siteConfig?.recommendWeights);
  const typeBonus = normalizeTypeBonus(siteConfig?.recommendTypeBonus);
  const items: RecommendItem[] = [];

  // 帖子
  for (const post of filteredPosts) {
    const likeCount = likeCounts.get(`post:${post.id}`) ?? 0;
    const commentCount = commentCounts.get(post.id) ?? 0;
    const followBonus = user && followSet.has(post.authorId) ? 1 : 0;
    const blockBonus = post.blockId && userBlocks.has(post.blockId) ? 1 : 0;

    const freshness=timeDecay(post.createdAt);
    const notice=!!post.notice && post.visibility==="public";
    const direction=post.visibility==="public" ? post.direction : 0;
    const engagement=likeCount*weights.like+commentCount*weights.comment;
    const base = (channel==="posts" ? 4*Math.log1p(Math.max(0,engagement))*freshness : engagement) +
      followBonus * weights.follow +
      blockBonus * weights.block +
      freshness * weights.time +
      stableRandom(post.id) * weights.random +
      typeBonus.post;
    const score = notice ? Number.MAX_SAFE_INTEGER :
      direction===1 ? base+12 : direction===-1 ? base*0.1-8 : base;

    // 匿名规则：authorVisible=0 且无匿名查看权限 → 不返回作者信息
    const showAuthor = post.authorVisible === 1 || can(user, PERM_VIEW_ANONYMOUS_IDENTITY);

    items.push({
      type: "post",
      id: post.id,
      score,
      data: {
        id: post.id,
        announcement: notice,
        title: post.title,
        content: post.content,
        isAgent: !!post.isAgent,
        authorId: showAuthor ? post.authorId : null,
        author: showAuthor ? authors.get(post.authorId) ?? null : null,
        authorVisible: post.authorVisible === 1,
        isPinned: !!post.isPinned,
        ...(viewer ? { liked: !!post.liked, saved: !!post.saved } : {}),
        likeCount,
        commentCount,
        /** 当前用户是否关注了作者（用于卡片展示） */
        followed: showAuthor && followSet.has(post.authorId),
        createdAt: post.createdAt,
      },
    });
  }

  // 表白墙
  for (const confession of confessions.results) {
    const likeCount = likeCounts.get(`confession:${confession.id}`) ?? 0;

    const score =
      likeCount * weights.like +
      timeDecay(confession.createdAt) * weights.time +
      stableRandom(confession.id) * weights.random +
      typeBonus.confession;

    items.push({
      type: "confession",
      id: confession.id,
      score,
      data: {
        id: confession.id,
        content: confession.content,
        likeCount,
        createdAt: confession.createdAt,
      },
    });
  }

  // 大事记
  for (const event of timelines.results) {
    const likeCount = likeCounts.get(`timeline:${event.id}`) ?? 0;

    const score =
      likeCount * weights.like +
      timeDecay(event.createdAt) * weights.time +
      stableRandom(event.id) * weights.random +
      typeBonus.timeline;

    items.push({
      type: "timeline",
      id: event.id,
      score,
      data: {
        id: event.id,
        title: event.title,
        description: event.description,
        eventDate: event.eventDate,
        likeCount,
        createdAt: event.createdAt,
      },
    });
  }

  // 投票
  for (const vote of votes.results) {
    const likeCount = likeCounts.get(`vote:${vote.id}`) ?? 0;

    const score =
      likeCount * weights.like +
      timeDecay(vote.createdAt) * weights.time +
      stableRandom(vote.id) * weights.random +
      typeBonus.vote;

    items.push({
      type: "vote",
      id: vote.id,
      score,
      data: {
        id: vote.id,
        title: vote.title,
        description: vote.description,
        endAt: vote.endAt,
        isClosed: !!vote.isClosed,
        likeCount,
        createdAt: vote.createdAt,
      },
    });
  }

  // ----------------------------------------------------------
  //  5. 排序 + 游标分页
  // ----------------------------------------------------------

  // 按 score 降序，同 score 按 id 升序
  items.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));

  // 剔除已置顶的内容（它们在上面单独展示）
  let visible = items;
  if (exclude && exclude.size > 0) {
    visible = items.filter((item) => item.data.announcement || !exclude.has(`${item.type}:${item.id}`));
  }

  // 应用游标过滤
  let filtered = visible;
  if (lastScore !== undefined && lastId) {
    filtered = visible.filter(
      (item) => item.score < lastScore || (item.score === lastScore && item.id.localeCompare(lastId)>0)
    );
  }

  // 取前 limit 条
  const page = filtered.slice(0, limit);

  // 构建游标
  const nextCursor =
    page.length === limit && filtered.length > limit
      ? { lastScore: page[page.length - 1].score, lastId: page[page.length - 1].id }
      : null;

  return { items: page, nextCursor };
}

// ============================================================
//  内部辅助函数
// ============================================================

/** 批量查询点赞数 */
async function batchGetLikeCounts(
  db: D1Database,
  groups: { type: string; ids: string[] }[]
): Promise<Map<string, number>> {
  const map = new Map<string, number>();

  for (const group of groups) {
    if (!group.ids.length) continue;

    // 分批查询（避免 SQL 参数过多）
    const batchSize = 50;
    for (let i = 0; i < group.ids.length; i += batchSize) {
      const batch = group.ids.slice(i, i + batchSize);
      const placeholders = batch.map(() => "?").join(",");
      const rows = await db
        .prepare(
          `SELECT targetId, COUNT(*) as count FROM likes
           WHERE targetType = ? AND targetId IN (${placeholders})
           GROUP BY targetId`
        )
        .bind(group.type, ...batch)
        .all<{ targetId: string; count: number }>();

      for (const row of rows.results) {
        map.set(`${group.type}:${row.targetId}`, row.count);
      }
    }
  }

  return map;
}

/** 批量查询评论数（仅帖子） */
async function batchGetCommentCounts(
  db: D1Database,
  postIds: string[]
): Promise<Map<string, number>> {
  const map = new Map<string, number>();
  if (!postIds.length) return map;

  const batchSize = 50;
  for (let i = 0; i < postIds.length; i += batchSize) {
    const batch = postIds.slice(i, i + batchSize);
    const placeholders = batch.map(() => "?").join(",");
    const rows = await db
      .prepare(
        `SELECT parentId, COUNT(*) as count FROM post
         WHERE parentId IN (${placeholders}) AND isDeleted = 0
         GROUP BY parentId`
      )
      .bind(...batch)
      .all<{ parentId: string; count: number }>();

    for (const row of rows.results) {
      map.set(row.parentId, row.count);
    }
  }

  return map;
}

/** 批量查询关注关系 */
async function batchGetFollowStatus(
  db: D1Database,
  followerId: string | null,
  authorIds: string[]
): Promise<Set<string>> {
  const set = new Set<string>();
  if (!followerId || !authorIds.length) return set;

  const unique = [...new Set(authorIds)];
  const batchSize = 50;
  for (let i = 0; i < unique.length; i += batchSize) {
    const batch = unique.slice(i, i + batchSize);
    const placeholders = batch.map(() => "?").join(",");
    const rows = await db
      .prepare(
        `SELECT followingId FROM follow
         WHERE followerId = ? AND followingId IN (${placeholders})`
      )
      .bind(followerId, ...batch)
      .all<{ followingId: string }>();

    for (const row of rows.results) {
      set.add(row.followingId);
    }
  }

  return set;
}

/** 批量查询作者资料（username / badge / avatar；nameColor 按用户等级动态计算） */
async function batchGetAuthors(
  db: D1Database,
  authorIds: string[],
  nameColors: Record<UserLevel, string>
): Promise<Map<string, RecommendPostAuthor>> {
  const map = new Map<string, RecommendPostAuthor>();
  const unique = [...new Set(authorIds)];
  if (!unique.length) return map;

  const batchSize = 50;
  for (let i = 0; i < unique.length; i += batchSize) {
    const batch = unique.slice(i, i + batchSize);
    const placeholders = batch.map(() => "?").join(",");
    // 头像存于 Better Auth 的 user 表 image 字段，左连接一并查出；
    // permissions 用于按等级计算 nameColor
    const rows = await db
      .prepare(
        `SELECT p.userId, p.username, p.permissions, ${verificationColumn}, p.badge, u.image AS avatar
         FROM user_profile p
         LEFT JOIN user u ON u.id = p.userId
         WHERE p.userId IN (${placeholders})`
      )
      .bind(...batch)
      .all<{
        userId: string;
        username: string;
        permissions: number;
        verifiedRole: VerifiedRole;
        badge: string | null;
        avatar: string | null;
      }>();

    for (const row of rows.results) {
      map.set(row.userId, {
        id: row.userId,
        username: row.username,
        // nameColor 不再取 user_profile.nameColor，按用户等级动态计算
        nameColor: computeNameColor(BigInt(row.permissions), nameColors),
        verifiedRole: row.verifiedRole,
        badge: row.badge,
        avatar: row.avatar,
      });
    }
  }

  return map;
}

/** 获取用户加入的所有板块 ID */
async function getUserBlockIds(
  db: D1Database,
  userId: string
): Promise<Set<string>> {
  const set = new Set<string>();

  const rows = await db
    .prepare("SELECT blockId FROM block_member WHERE userId = ?")
    .bind(userId)
    .all<{ blockId: string }>();

  for (const row of rows.results) {
    set.add(row.blockId);
  }

  return set;
}
