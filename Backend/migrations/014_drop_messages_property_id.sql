USE `studystay`;

ALTER TABLE messages
  DROP FOREIGN KEY messages_ibfk_3,
  DROP INDEX property_id,
  DROP COLUMN property_id;
