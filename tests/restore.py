"""Exercise backup and recovery with generated rows only."""
from pathlib import Path
import sqlite3
from tempfile import TemporaryDirectory

with TemporaryDirectory() as temp:
    root = Path(temp)
    source = sqlite3.connect(root / "fixture.db")
    for migration in sorted(Path("migrations").glob("*.sql")):
        source.executescript(migration.read_text())
    source.execute("INSERT INTO user(id,name) VALUES('fixture','模拟用户')")
    source.execute("""INSERT INTO post(id,authorId,content,createdAt,updatedAt)
                      VALUES('p','fixture','测试帖子','t','t')""")
    source.execute("INSERT INTO ly_case(id,postId,version) VALUES('c','p','t')")
    source.execute("INSERT INTO ly_saved(userId,postId) VALUES('fixture','p')")
    source.commit()
    dump = "\n".join(source.iterdump())
    restored = sqlite3.connect(root / "restored.db")
    restored.executescript(dump)
    assert restored.execute("PRAGMA integrity_check").fetchone() == ("ok",)
    assert not restored.execute("PRAGMA foreign_key_check").fetchall()
    assert restored.execute("SELECT count(*) FROM ly_saved JOIN post ON postId=post.id").fetchone() == (1,)
    restored.execute("UPDATE ly_case SET state='second',firstBy='a' WHERE id='c'")
    restored.execute("UPDATE ly_case SET state='removed',decidedBy='b' WHERE id='c'")
    assert restored.execute("SELECT isDeleted FROM post WHERE id='p'").fetchone() == (1,)
    print("PASS synthetic SQL export, restore, references, review triggers")
    import runpy
    inspect = runpy.run_path('scripts/check_restore.py')['inspect']
    media = root / 'bucket'
    for folder in ['photos','thumbs']:
        (media / folder).mkdir(parents=True)
        (media / folder / 'sample.jpg').write_bytes(b'sample')
    restored.execute("INSERT INTO ly_photo(key,thumb,owner,bytes) VALUES('photos/sample.jpg','thumbs/sample.jpg','fixture',12)")
    restored.commit()
    assert inspect(root/'restored.db',media)['size_mismatch']==0
    (media/'thumbs/sample.jpg').write_bytes(b'tiny')
    assert inspect(root/'restored.db',media)['size_mismatch']==1
    (media/'thumbs/sample.jpg').rename(media/'thumbs/moved.jpg')
    assert inspect(root/'restored.db',media)['missing']==1
    print("PASS read-only media reconciliation, missing and truncated objects")
