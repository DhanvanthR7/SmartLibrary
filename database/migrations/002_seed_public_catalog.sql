-- Public catalogue seed for a new SmartLib production database.
-- Contains the active branch and approved book details/copy counts only.
-- No accounts, personal details, loans, fines, or OTPs are included.

INSERT INTO branches (name, code, is_active) VALUES ('Main Campus Library', 'MAIN', TRUE) ON CONFLICT (code) DO NOTHING;

WITH seed_books (book_code, title, author, publisher, isbn, category, edition, publication_year, description, cover_image, book_type, copy_count) AS (VALUES
('BK001', 'Atomic Habits', 'James Clear', 'Avery', '9780735211292', 'Self Help', NULL, '2018', 'A practical guide to building good habits.', NULL, 'physical', 1),
('BK002', 'Clean Code', 'Robert C. Martin', 'Prentice Hall', '9780132350884', 'Technology', NULL, '2008', 'A guide to writing clean and maintainable code.', NULL, 'physical', 1),
('BK003', 'The Alchemist', 'Paulo Coelho', 'HarperOne', '9780062315007', 'Fiction', NULL, '1988', 'A story about following your dreams.', NULL, 'physical', 1),
('SL-SAMPLE-79C522835542', 'The Pragmatic Programmer', 'David Thomas and Andrew Hunt', NULL, NULL, 'Technology', NULL, '2019', NULL, NULL, 'physical', 2),
('SL-SAMPLE-B4B2401A08F3', 'Designing Data-Intensive Applications', 'Martin Kleppmann', NULL, NULL, 'Technology', NULL, '2017', NULL, NULL, 'physical', 2),
('SL-SAMPLE-660294370438', 'Python Crash Course', 'Eric Matthes', NULL, NULL, 'Technology', NULL, '2019', NULL, NULL, 'physical', 2),
('SL-SAMPLE-A10B04FE2792', 'Eloquent JavaScript', 'Marijn Haverbeke', NULL, NULL, 'Technology', NULL, '2018', NULL, NULL, 'physical', 2),
('SL-SAMPLE-C6D8A658DBBE', 'Deep Work', 'Cal Newport', NULL, NULL, 'Self Help', NULL, '2016', NULL, NULL, 'physical', 2),
('SL-SAMPLE-52D24F20290E', 'Mindset', 'Carol S. Dweck', NULL, NULL, 'Self Help', NULL, '2006', NULL, NULL, 'physical', 2),
('SL-SAMPLE-951FAE3C6517', 'The Psychology of Money', 'Morgan Housel', NULL, NULL, 'Finance', NULL, '2020', NULL, NULL, 'physical', 2),
('SL-SAMPLE-53415094686A', 'A Brief History of Time', 'Stephen Hawking', NULL, NULL, 'Technology', NULL, '1988', NULL, NULL, 'physical', 2),
('SL-SAMPLE-C9623003A728', 'Sapiens', 'Yuval Noah Harari', NULL, NULL, 'Fiction', NULL, '2011', NULL, NULL, 'physical', 2),
('SL-SAMPLE-35B0453FF7FF', 'Dune', 'Frank Herbert', NULL, NULL, 'Fiction', NULL, '1965', NULL, NULL, 'physical', 2),
('SL-SAMPLE-1D84DD864E46', 'Pride and Prejudice', 'Jane Austen', NULL, NULL, 'Fiction', NULL, '1813', NULL, NULL, 'physical', 2),
('SL-SAMPLE-2110E2160934', '1984', 'George Orwell', NULL, NULL, 'Fiction', NULL, '1949', NULL, NULL, 'physical', 2),
('SL-SAMPLE-988E6AAC3220', 'The Hobbit', 'J. R. R. Tolkien', NULL, NULL, 'Fiction', NULL, '1937', NULL, NULL, 'physical', 2),
('SL-SAMPLE-AF4858ED966C', 'To Kill a Mockingbird', 'Harper Lee', NULL, NULL, 'Fiction', NULL, '1960', NULL, NULL, 'physical', 2),
('SL-SAMPLE-E739415ED1A7', 'The Great Gatsby', 'F. Scott Fitzgerald', NULL, NULL, 'Fiction', NULL, '1925', NULL, NULL, 'physical', 2),
('SL-SAMPLE-09C604E283B1', 'The Adventures of Sherlock Holmes', 'Arthur Conan Doyle', NULL, NULL, 'Fiction', NULL, '1892', NULL, NULL, 'physical', 2),
('SL-SAMPLE-9BC240209AEC', 'Little Women', 'Louisa May Alcott', NULL, NULL, 'Fiction', NULL, '1868', NULL, NULL, 'physical', 2),
('SL-SAMPLE-A1F5A9C9FCD3', 'Educated', 'Tara Westover', NULL, NULL, 'Self Help', NULL, '2018', NULL, NULL, 'physical', 2),
('SL-SAMPLE-E0570F764F04', 'Thinking, Fast and Slow', 'Daniel Kahneman', NULL, NULL, 'Self Help', NULL, '2011', NULL, NULL, 'physical', 2),
('SL-SAMPLE-B7730C84334A', 'The Lean Startup', 'Eric Ries', NULL, NULL, 'Finance', NULL, '2011', NULL, NULL, 'physical', 2),
('SL-SAMPLE-FAFA63114241', 'Rich Dad Poor Dad', 'Robert T. Kiyosaki', NULL, NULL, 'Finance', NULL, '1997', NULL, NULL, 'physical', 2),
('SL-SAMPLE-AEAFF6E65310', 'The Silent Patient', 'Alex Michaelides', NULL, NULL, 'Fiction', NULL, '2019', NULL, NULL, 'physical', 2),
('SL-SAMPLE-98C9687FD6EA', 'The Midnight Library', 'Matt Haig', NULL, NULL, 'Fiction', NULL, '2020', NULL, NULL, 'physical', 2),
('SL-SAMPLE-81CDB896DB8B', 'The Book Thief', 'Markus Zusak', NULL, NULL, 'Fiction', NULL, '2005', NULL, NULL, 'physical', 2)
), new_books AS (INSERT INTO books (book_code, title, author, publisher, isbn, category, edition, publication_year, description, cover_image, book_type, approval_status) SELECT book_code, title, author, publisher, isbn, category, edition, publication_year, description, cover_image, book_type, 'approved' FROM seed_books ON CONFLICT (book_code) DO NOTHING RETURNING id, book_code), target_branch AS (SELECT id FROM branches WHERE code = 'MAIN' LIMIT 1)
INSERT INTO book_copies (book_id, branch_id, copy_code, status)
SELECT new_books.id, target_branch.id, new_books.book_code || '-C' || lpad(copies.copy_number::text, 2, '0'), 'available'
FROM new_books JOIN seed_books USING (book_code)
CROSS JOIN target_branch
CROSS JOIN LATERAL generate_series(1, seed_books.copy_count) AS copies(copy_number)
ON CONFLICT (copy_code) DO NOTHING;
