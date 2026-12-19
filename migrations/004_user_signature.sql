-- 004: 用户个性签名
--
-- 在 user_profile 表新增 signature 字段，用于保存用户主页展示的个性签名。
-- 留空（NULL）表示未设置个性签名。

ALTER TABLE user_profile ADD COLUMN signature TEXT;
