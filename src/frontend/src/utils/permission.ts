/**
 * 权限工具
 *
 * 与后端 src/shared/permissions.ts 的权限位定义保持一致（全站位 0-38，板块位 0-14）。
 * 后端权限掩码以十进制字符串返回（BigInt 无法 JSON 序列化），
 * hasPermission 同时接受 bigint / 十进制字符串 / 数字。
 */

// ============================================================
//  全站权限位（0-38），与后端一一对应
// ============================================================

export const PERM_VIEW_SITE = 0;
export const PERM_CREATE_POST = 1;
export const PERM_COMMENT = 2;
export const PERM_LIKE = 3;
export const PERM_EDIT_OWN_POST = 4;
export const PERM_DELETE_OWN_POST = 5;
export const PERM_EDIT_OTHERS_POST = 6;
export const PERM_DELETE_OTHERS_POST = 7;
export const PERM_PIN_POST = 8;
export const PERM_CREATE_CONFESSION = 9;
export const PERM_VIEW_CONFESSION = 10;
export const PERM_VIEW_POST = 11;
export const PERM_VIEW_TIMELINE = 12;
export const PERM_SUBMIT_TIMELINE = 13;
export const PERM_REVIEW_TIMELINE = 14;
export const PERM_EDIT_OTHERS_PERMISSION = 15;
export const PERM_ACCESS_ADMIN_PANEL = 16;
export const PERM_VIEW_DATABASE = 17;
export const PERM_EDIT_DATABASE = 18;
export const PERM_SUBMIT_PERMISSION_REQUEST = 19;
export const PERM_SUBMIT_REPORT = 20;
export const PERM_SUBMIT_APPEAL = 21;
export const PERM_SUBMIT_BLOCK_CREATE = 22;
export const PERM_MANAGE_BLOCK = 23;
export const PERM_VIEW_TICKET = 24;
export const PERM_HANDLE_TICKET = 25;
export const PERM_MODIFY_OWN_USERNAME = 26;
export const PERM_SET_NAME_BADGE = 27;
export const PERM_SUBMIT_VERIFICATION = 28;
export const PERM_MODIFY_PASSWORD = 29;
export const PERM_FOLLOW_USER = 30;
export const PERM_ENABLE_QUESTION_BOX = 31;
export const PERM_VIEW_QUESTION_BOX = 32;
export const PERM_ASK_QUESTION = 33;
export const PERM_VIEW_ANONYMOUS_IDENTITY = 34;
export const PERM_VIEW_ADMIN_LOG = 35;
export const PERM_UPLOAD_IMAGE = 36;
export const PERM_CREATE_VOTE = 37;
export const PERM_SEND_PRIVATE_MESSAGE = 38;

/** 全部 39 个站点权限位全开（0-38 位全 1，与后端 ALL_PERMISSIONS_MASK 一致） */
export const ALL_SITE_PERMISSION_MASK = (1n << 39n) - 1n;

/** 站点权限位元信息（用于权限编辑弹窗展示） */
export interface SitePermissionItem {
  bit: number;
  label: string;
  /** 风险或后果提示（仅高危权限需要） */
  hint?: string;
}

/** 站点权限分组（顺序即弹窗展示顺序，覆盖全部 0-38 位） */
export const SITE_PERMISSION_GROUPS: {
  key: string;
  label: string;
  items: SitePermissionItem[];
}[] = [
  {
    key: "visit",
    label: "访问与浏览",
    items: [
      { bit: PERM_VIEW_SITE, label: "进入站点", hint: "关闭后该用户将无法进入站点" },
      { bit: PERM_VIEW_POST, label: "查看帖子" },
      { bit: PERM_VIEW_TIMELINE, label: "查看大事记" },
      { bit: PERM_VIEW_CONFESSION, label: "查看表白墙" },
      { bit: PERM_VIEW_QUESTION_BOX, label: "查看提问箱" },
    ],
  },
  {
    key: "content",
    label: "内容发布",
    items: [
      { bit: PERM_CREATE_POST, label: "发帖" },
      { bit: PERM_COMMENT, label: "评论" },
      { bit: PERM_LIKE, label: "点赞" },
      { bit: PERM_EDIT_OWN_POST, label: "编辑自己的帖子" },
      { bit: PERM_DELETE_OWN_POST, label: "删除自己的帖子" },
      { bit: PERM_CREATE_CONFESSION, label: "发布表白墙" },
      { bit: PERM_SUBMIT_TIMELINE, label: "提交大事记" },
      { bit: PERM_UPLOAD_IMAGE, label: "发布图片" },
      { bit: PERM_CREATE_VOTE, label: "创建投票" },
    ],
  },
  {
    key: "account",
    label: "账号与社交",
    items: [
      { bit: PERM_MODIFY_OWN_USERNAME, label: "修改用户名" },
      { bit: PERM_SET_NAME_BADGE, label: "设置昵称徽章" },
      { bit: PERM_MODIFY_PASSWORD, label: "修改密码" },
      { bit: PERM_FOLLOW_USER, label: "关注他人" },
      { bit: PERM_SEND_PRIVATE_MESSAGE, label: "发送私信" },
      { bit: PERM_ENABLE_QUESTION_BOX, label: "启用提问箱" },
      { bit: PERM_ASK_QUESTION, label: "向提问箱提问" },
      { bit: PERM_SUBMIT_VERIFICATION, label: "提交认证" },
      { bit: PERM_SUBMIT_PERMISSION_REQUEST, label: "提交权限申请" },
      { bit: PERM_SUBMIT_REPORT, label: "提交举报" },
      { bit: PERM_SUBMIT_APPEAL, label: "提交申诉" },
      { bit: PERM_SUBMIT_BLOCK_CREATE, label: "提交创建板块申请" },
    ],
  },
  {
    key: "admin",
    label: "站点管理",
    items: [
      { bit: PERM_ACCESS_ADMIN_PANEL, label: "进入管理面板", hint: "管理面板入口" },
      { bit: PERM_EDIT_OTHERS_POST, label: "编辑他人帖子" },
      { bit: PERM_DELETE_OTHERS_POST, label: "删除他人帖子" },
      { bit: PERM_PIN_POST, label: "置顶帖子" },
      { bit: PERM_REVIEW_TIMELINE, label: "审核大事记" },
      { bit: PERM_MANAGE_BLOCK, label: "全站板块管理" },
      { bit: PERM_VIEW_TICKET, label: "查看工单" },
      { bit: PERM_HANDLE_TICKET, label: "处理工单" },
      { bit: PERM_VIEW_ANONYMOUS_IDENTITY, label: "查看匿名身份" },
      { bit: PERM_VIEW_ADMIN_LOG, label: "查看管理日志" },
      { bit: PERM_VIEW_DATABASE, label: "查看数据库", hint: "可读取全站数据" },
      { bit: PERM_EDIT_DATABASE, label: "执行 SQL", hint: "仅超级管理员可执行只读查询" },
      { bit: PERM_EDIT_OTHERS_PERMISSION, label: "编辑他人权限", hint: "可修改其他用户权限" },
    ],
  },
];

// ============================================================
//  板块权限位（0-14），与后端 shared/permissions.ts 一致
// ============================================================

export const BLOCK_PERM_VIEW = 0;
export const BLOCK_PERM_CREATE_POST = 1;
export const BLOCK_PERM_COMMENT = 2;
export const BLOCK_PERM_LIKE = 3;
export const BLOCK_PERM_EDIT_OWN_POST = 4;
export const BLOCK_PERM_DELETE_OWN_POST = 5;
export const BLOCK_PERM_EDIT_OTHERS_POST = 6;
export const BLOCK_PERM_DELETE_OTHERS_POST = 7;
export const BLOCK_PERM_PIN_POST = 8;
export const BLOCK_PERM_APPROVE_JOIN = 9;
export const BLOCK_PERM_MANAGE_MEMBER = 10;
export const BLOCK_PERM_MANAGE_ROLE = 11;
export const BLOCK_PERM_UPLOAD_IMAGE = 12;
export const BLOCK_PERM_DELETE = 13;
export const BLOCK_PERM_TRANSFER = 14;

/** 板块权限位元信息（用于权限编辑弹窗展示） */
export const BLOCK_PERMISSION_BITS: { bit: number; label: string }[] = [
  { bit: BLOCK_PERM_VIEW, label: "浏览板块" },
  { bit: BLOCK_PERM_CREATE_POST, label: "发帖" },
  { bit: BLOCK_PERM_COMMENT, label: "评论" },
  { bit: BLOCK_PERM_LIKE, label: "点赞" },
  { bit: BLOCK_PERM_EDIT_OWN_POST, label: "编辑自己的帖子" },
  { bit: BLOCK_PERM_DELETE_OWN_POST, label: "删除自己的帖子" },
  { bit: BLOCK_PERM_EDIT_OTHERS_POST, label: "编辑他人帖子" },
  { bit: BLOCK_PERM_DELETE_OTHERS_POST, label: "删除他人帖子" },
  { bit: BLOCK_PERM_PIN_POST, label: "置顶帖子" },
  { bit: BLOCK_PERM_APPROVE_JOIN, label: "审批加入申请" },
  { bit: BLOCK_PERM_MANAGE_MEMBER, label: "管理成员" },
  { bit: BLOCK_PERM_MANAGE_ROLE, label: "修改成员权限" },
  { bit: BLOCK_PERM_UPLOAD_IMAGE, label: "上传图片" },
  { bit: BLOCK_PERM_DELETE, label: "删除板块" },
  { bit: BLOCK_PERM_TRANSFER, label: "转让板块" },
];

// ============================================================
//  工具函数
// ============================================================

/**
 * 将权限值归一化为 bigint
 *
 * @param permissions bigint / 十进制字符串（后端响应格式）/ 数字
 */
export function toPermissionsBigInt(
  permissions: bigint | string | number
): bigint {
  if (typeof permissions === "bigint") return permissions;
  try {
    return BigInt(permissions);
  } catch {
    return 0n;
  }
}

/**
 * 检查权限中是否包含指定位
 *
 * @param permissions 权限掩码（bigint 或十进制字符串）
 * @param bit         权限位位置（如 PERM_CREATE_POST）
 */
export function hasPermission(
  permissions: bigint | string | number,
  bit: number
): boolean {
  if ([PERM_VIEW_DATABASE, PERM_EDIT_DATABASE, PERM_EDIT_OTHERS_PERMISSION].includes(bit)) {
    return toPermissionsBigInt(permissions) === ALL_SITE_PERMISSION_MASK;
  }
  const mask = 1n << BigInt(bit);
  return (toPermissionsBigInt(permissions) & mask) === mask;
}
