import { type CurrentUser } from "../utils/permission";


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
        AND b.isArchived=0
      ))`,
    params: [+includeOwnPrivate, id, id, id],
  };
}
