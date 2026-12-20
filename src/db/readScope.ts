import { can, type CurrentUser } from "../utils/permission";
import { PERM_MANAGE_BLOCK } from "../shared/permissions";

/** Apply before LIMIT. Outer table must be named post. */
export function readScope(
  user: CurrentUser | null,
  includeOwnPrivate: boolean,
) {
  const id = user?.id ?? null;
  return {
    sql: `(post.visibility='public' OR
      (post.visibility='private' AND ?=1 AND post.authorId=?) OR
      (post.visibility='selected' AND (post.authorId=? OR EXISTS (
        SELECT 1 FROM post_visibility v WHERE v.postId=post.id AND v.userId=?))))
      AND (post.blockId IS NULL OR EXISTS (
        SELECT 1 FROM block b WHERE b.id=post.blockId AND b.isDeleted=0
        AND (?=1 OR EXISTS (SELECT 1 FROM block_member m WHERE m.blockId=b.id AND m.userId=?))
      ))`,
    params: [+includeOwnPrivate, id, id, id, +can(user, PERM_MANAGE_BLOCK), id],
  };
}
