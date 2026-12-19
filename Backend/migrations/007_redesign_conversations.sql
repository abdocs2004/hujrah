USE `studystay`;

ALTER TABLE conversations
  DROP FOREIGN KEY conversations_ibfk_1,
  DROP FOREIGN KEY conversations_ibfk_2,
  DROP FOREIGN KEY conversations_ibfk_3,
  DROP INDEX student_id,
  DROP INDEX owner_id;

ALTER TABLE conversations
  MODIFY property_id INT NULL,
  ADD COLUMN user1_id INT NULL AFTER id,
  ADD COLUMN user2_id INT NULL AFTER user1_id,
  ADD COLUMN post_id INT NULL AFTER property_id;

UPDATE conversations
SET user1_id = LEAST(student_id, owner_id),
    user2_id = GREATEST(student_id, owner_id);

ALTER TABLE conversations
  MODIFY user1_id INT NOT NULL,
  MODIFY user2_id INT NOT NULL,
  ADD CONSTRAINT chk_conversations_user_order CHECK (user1_id < user2_id),
  ADD CONSTRAINT fk_conversations_user1 FOREIGN KEY (user1_id) REFERENCES users(id) ON DELETE CASCADE,
  ADD CONSTRAINT fk_conversations_user2 FOREIGN KEY (user2_id) REFERENCES users(id) ON DELETE CASCADE,
  ADD CONSTRAINT fk_conversations_property FOREIGN KEY (property_id) REFERENCES properties(id) ON DELETE SET NULL,
  ADD CONSTRAINT fk_conversations_post FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE SET NULL,
  ADD COLUMN property_context_id INT NOT NULL DEFAULT 0,
  ADD COLUMN post_context_id INT NOT NULL DEFAULT 0;

UPDATE conversations
SET property_context_id = COALESCE(property_id, 0),
    post_context_id = COALESCE(post_id, 0);

ALTER TABLE conversations
  ADD UNIQUE KEY uq_conversation_context (user1_id, user2_id, property_context_id, post_context_id);

ALTER TABLE conversations
  DROP COLUMN student_id,
  DROP COLUMN owner_id;

