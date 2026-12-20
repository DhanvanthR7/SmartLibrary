-- Enrich the public catalogue with cover art and a varied number of copies.
-- Safe to run more than once: book covers are updated in place and existing
-- copy codes are retained, with only missing copies added.
SET search_path TO public;

WITH catalog (book_code, cover_id, copy_count) AS (VALUES
  ('BK001', 12539702, 6),
  ('BK002', 8065615, 5),
  ('BK003', 14846382, 8),
  ('SL-SAMPLE-79C522835542', 10143650, 5),
  ('SL-SAMPLE-B4B2401A08F3', 8434671, 4),
  ('SL-SAMPLE-660294370438', 8245395, 7),
  ('SL-SAMPLE-A10B04FE2792', 7082166, 4),
  ('SL-SAMPLE-C6D8A658DBBE', 7988607, 6),
  ('SL-SAMPLE-52D24F20290E', 746414, 5),
  ('SL-SAMPLE-951FAE3C6517', 10389354, 8),
  ('SL-SAMPLE-53415094686A', 10432365, 4),
  ('SL-SAMPLE-C9623003A728', 8634250, 7),
  ('SL-SAMPLE-35B0453FF7FF', 11481354, 9),
  ('SL-SAMPLE-1D84DD864E46', 14348537, 6),
  ('SL-SAMPLE-2110E2160934', 15281890, 8),
  ('SL-SAMPLE-988E6AAC3220', 14627509, 7),
  ('SL-SAMPLE-AF4858ED966C', 14351077, 5),
  ('SL-SAMPLE-E739415ED1A7', 10590366, 4),
  ('SL-SAMPLE-09C604E283B1', 6717853, 6),
  ('SL-SAMPLE-9BC240209AEC', 8775559, 5),
  ('SL-SAMPLE-A1F5A9C9FCD3', 8314077, 3),
  ('SL-SAMPLE-E0570F764F04', 13290711, 4),
  ('SL-SAMPLE-B7730C84334A', 7104760, 5),
  ('SL-SAMPLE-FAFA63114241', 8315603, 7),
  ('SL-SAMPLE-AEAFF6E65310', 9407338, 6),
  ('SL-SAMPLE-98C9687FD6EA', 10313767, 8),
  ('SL-SAMPLE-81CDB896DB8B', 15267110, 5)
)
UPDATE books AS b
SET cover_image = 'https://covers.openlibrary.org/b/id/' || c.cover_id || '-L.jpg?default=false'
FROM catalog AS c
WHERE b.book_code = c.book_code;

WITH catalog (book_code, copy_count) AS (VALUES
  ('BK001', 6), ('BK002', 5), ('BK003', 8),
  ('SL-SAMPLE-79C522835542', 5), ('SL-SAMPLE-B4B2401A08F3', 4),
  ('SL-SAMPLE-660294370438', 7), ('SL-SAMPLE-A10B04FE2792', 4),
  ('SL-SAMPLE-C6D8A658DBBE', 6), ('SL-SAMPLE-52D24F20290E', 5),
  ('SL-SAMPLE-951FAE3C6517', 8), ('SL-SAMPLE-53415094686A', 4),
  ('SL-SAMPLE-C9623003A728', 7), ('SL-SAMPLE-35B0453FF7FF', 9),
  ('SL-SAMPLE-1D84DD864E46', 6), ('SL-SAMPLE-2110E2160934', 8),
  ('SL-SAMPLE-988E6AAC3220', 7), ('SL-SAMPLE-AF4858ED966C', 5),
  ('SL-SAMPLE-E739415ED1A7', 4), ('SL-SAMPLE-09C604E283B1', 6),
  ('SL-SAMPLE-9BC240209AEC', 5), ('SL-SAMPLE-A1F5A9C9FCD3', 3),
  ('SL-SAMPLE-E0570F764F04', 4), ('SL-SAMPLE-B7730C84334A', 5),
  ('SL-SAMPLE-FAFA63114241', 7), ('SL-SAMPLE-AEAFF6E65310', 6),
  ('SL-SAMPLE-98C9687FD6EA', 8), ('SL-SAMPLE-81CDB896DB8B', 5)
)
INSERT INTO book_copies (book_id, branch_id, copy_code, status)
SELECT b.id,
       branch.id,
       b.book_code || '-C' || lpad(copy_number::text, 2, '0'),
       'available'
FROM catalog AS c
JOIN books AS b ON b.book_code = c.book_code
JOIN branches AS branch ON branch.code = 'MAIN'
CROSS JOIN LATERAL generate_series(1, c.copy_count) AS copies(copy_number)
WHERE NOT EXISTS (
  SELECT 1
  FROM book_copies AS existing
  WHERE existing.copy_code = b.book_code || '-C' || lpad(copy_number::text, 2, '0')
);
