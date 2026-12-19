USE `studystay`;

CREATE TABLE IF NOT EXISTS universities (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(150) NOT NULL UNIQUE,
  slug VARCHAR(150) NOT NULL UNIQUE,
  city VARCHAR(100) NOT NULL
) ENGINE=InnoDB;

INSERT INTO universities (name, slug, city) VALUES
  ('مودرن أكاديمي المعادي', 'modern-academy-maadi', 'المعادي'),
  ('جامعة القاهرة', 'cairo-university', 'الجيزة'),
  ('جامعة حلوان', 'helwan-university', 'حلوان'),
  ('جامعة عين شمس', 'ain-shams-university', 'القاهرة'),
  ('جامعة الأزهر', 'al-azhar-university', 'القاهرة')
ON DUPLICATE KEY UPDATE name = VALUES(name), city = VALUES(city);
