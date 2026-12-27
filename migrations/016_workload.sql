-- Keep the workbench's rolling seven-day totals bounded by completion date.
CREATE INDEX IF NOT EXISTS ly_completed_cases ON ly_case(changed,created)
WHERE state IN ('kept','removed','restored','upheld');
CREATE INDEX IF NOT EXISTS ly_completed_tickets ON ticket(updatedAt,createdAt) WHERE status='closed';
