-- Browsing and members' basic rights cannot be disabled by a club officer.
UPDATE block_member SET permissions=permissions | 4159 WHERE (permissions & 4159)<>4159;
