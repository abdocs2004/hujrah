USE `studystay`;

ALTER TABLE users
  DROP COLUMN university;

ALTER TABLE properties
  DROP COLUMN nearby_university;

ALTER TABLE posts
  DROP COLUMN university;
