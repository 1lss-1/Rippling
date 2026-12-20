"""Read-only consistency check for an offline SQLite copy and downloaded private bucket.
Only totals are printed. Never pass production data to this repository.
"""
import argparse
from pathlib import Path
import sqlite3
from urllib.parse import quote


def inspect(database, media):
    root = Path(media).resolve(strict=True)
    if not root.is_dir():
        raise ValueError('Expected a media directory')
    connection = sqlite3.connect(Path(database).resolve(strict=True).as_uri() + '?mode=ro', uri=True)
    counts = dict(photos=0, unknown_size=0, unbound=0, removed_reference=0, missing=0,
                  size_mismatch=0, unsafe_path=0, legacy_posts=0, integrity_errors=0)
    try:
        connection.execute('PRAGMA query_only=ON')
        connection.execute('BEGIN')
        if connection.execute('PRAGMA integrity_check').fetchone() != ('ok',):
            counts['integrity_errors'] += 1
        counts['integrity_errors'] += sum(1 for _ in connection.execute('PRAGMA foreign_key_check'))
        counts['legacy_posts'] = connection.execute("""
          SELECT count(*) FROM post WHERE content LIKE '%/api/image?key=images%2F%'
          OR content LIKE '%/api/image?key=images/%'
        """).fetchone()[0]
        for key, thumb, expected, post, content in connection.execute("""
          SELECT l.key,l.thumb,l.bytes,l.postId,p.content FROM ly_photo l LEFT JOIN post p ON l.postId=p.id
        """):
            counts['photos'] += 1
            if not post:
                counts['unbound'] += 1
            elif '/api/image?key=' + quote(key, safe='') not in (content or ''):
                counts['removed_reference'] += 1
            total = 0
            for name, prefix in [(key, 'photos/'), (thumb, 'thumbs/')]:
                if not name or not name.startswith(prefix) or '..' in Path(name).parts:
                    counts['unsafe_path'] += 1
                    break
                path = (root / name).resolve()
                if not path.is_relative_to(root):
                    counts['unsafe_path'] += 1
                    break
                if not path.is_file() or path.stat().st_size == 0:
                    counts['missing'] += 1
                    break
                total += path.stat().st_size
            else:
                if expected is None:
                    counts['unknown_size'] += 1
                elif total != expected:
                    counts['size_mismatch'] += 1
    finally:
        connection.close()
    return counts


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('database')
    parser.add_argument('media')
    result = inspect(**vars(parser.parse_args()))
    print(result)
    raise SystemExit(int(any(result[k] for k in ('integrity_errors','missing','size_mismatch','unsafe_path'))))
