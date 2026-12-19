import dotenv from 'dotenv';
import jwt from 'jsonwebtoken';
import { io } from 'socket.io-client';

dotenv.config();

const port = process.env.TEST_PORT || process.env.PORT || 5057;
const url = `http://localhost:${port}`;
const token = process.env.TEST_SOCKET_TOKEN || (
  process.env.TEST_USER_ID && process.env.JWT_SECRET
    ? jwt.sign({ id: Number(process.env.TEST_USER_ID), token_version: Number(process.env.TEST_TOKEN_VERSION || 0) }, process.env.JWT_SECRET)
    : null
);

const testRejected = await new Promise((resolve) => {
  const socket = io(url, { path: '/socket.io', autoConnect: false, timeout: 2000 });
  socket.on('connect_error', (error) => {
    console.log(`SOCKET_NO_TOKEN_REJECTED=${Boolean(error.message)}`);
    socket.close();
    resolve(true);
  });
  socket.connect();
});

if (token) {
  await new Promise((resolve) => {
    const socket = io(url, { path: '/socket.io', auth: { token }, timeout: 2000 });
    socket.once('connect', () => {
      console.log('SOCKET_TOKEN_ACCEPTED=true');
      if (!process.env.TEST_CONVERSATION_ID) {
        socket.close();
        resolve();
        return;
      }
      socket.emit('join_conversation', { conversation_id: Number(process.env.TEST_CONVERSATION_ID) }, (ack) => {
        console.log(`SOCKET_JOIN_ALLOWED=${Boolean(ack?.success)}`);
        socket.close();
        resolve();
      });
    });
    socket.once('connect_error', () => {
      console.log('SOCKET_TOKEN_ACCEPTED=false');
      socket.close();
      resolve();
    });
  });
}

process.exitCode = testRejected ? 0 : 1;
