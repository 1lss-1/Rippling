-- ============================================================
--  005: 私信（private message）与「发送私信」权限
--
--  1. private_message：一对一私信，senderId → receiverId；
--     isRead 供接收方未读计数使用，isDeleted 供举报处罚软删除使用。
--  2. 权限位 38（MASK_SEND_PRIVATE_MESSAGE = 1 << 38 = 274877906944）
--     默认授予已有正常用户，并同步写入站点默认权限，保证新注册用户也拥有。
--     被封禁（权限仅剩 view_site）或已注销的账号不自动授予。
-- ============================================================

CREATE TABLE IF NOT EXISTS private_message (
    id         TEXT PRIMARY KEY,
    senderId   TEXT NOT NULL REFERENCES user(id),
    receiverId TEXT NOT NULL REFERENCES user(id),
    content    TEXT NOT NULL,
    isRead     INTEGER NOT NULL DEFAULT 0,
    isDeleted  INTEGER NOT NULL DEFAULT 0,
    createdAt  TEXT NOT NULL,
    readAt     TEXT
);

-- 按发送者 / 接收者查会话列表与未读数
CREATE INDEX IF NOT EXISTS idx_private_message_sender ON private_message(senderId, createdAt);
CREATE INDEX IF NOT EXISTS idx_private_message_receiver ON private_message(receiverId, createdAt);
-- 按会话双方查询消息流
CREATE INDEX IF NOT EXISTS idx_private_message_pair ON private_message(senderId, receiverId, createdAt);

-- 已有正常用户授予「发送私信」权限（第 38 位）
UPDATE user_profile
SET permissions = permissions | 274877906944
WHERE COALESCE(isDeactivated, 0) = 0
  AND permissions NOT IN (0, 1);

-- 站点配置里的默认注册权限同步加上该位（D1 内置 JSON1 函数）
UPDATE site_config
SET configValue = json_set(
    configValue,
    '$.defaultPermissions',
    CAST(json_extract(configValue, '$.defaultPermissions') AS INTEGER) | 274877906944
)
WHERE configKey = 'site_config'
  AND json_valid(configValue)
  AND json_extract(configValue, '$.defaultPermissions') IS NOT NULL;
