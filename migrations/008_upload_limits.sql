-- UTC+8 每周一重置。预留记录也计数，防止并发上传绕过限额。
CREATE TABLE ly_upload (
  id TEXT PRIMARY KEY,
  owner TEXT NOT NULL,
  category TEXT NOT NULL CHECK(category IN ('image','evidence')),
  week TEXT NOT NULL,
  objectKey TEXT UNIQUE,
  created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX ly_upload_week ON ly_upload(owner,category,week);
ALTER TABLE ly_report ADD COLUMN screenshot TEXT;
CREATE INDEX ly_report_image ON ly_report(screenshot) WHERE screenshot IS NOT NULL;
CREATE INDEX ly_ticket_image ON ticket(json_extract(extraData,'$.screenshot'))
  WHERE json_valid(extraData);
