import { io, type Socket } from 'socket.io-client';

const socketUrl = import.meta.env.VITE_API_BASE_URL
  ? import.meta.env.VITE_API_BASE_URL.replace(/\/api\/v1\/?$/, '')
  : 'http://localhost:5000';

let socket: Socket | null = null;

export const connectSocket = (token: string) => {
  if (socket) return socket;
  socket = io(socketUrl, { path: '/socket.io', auth: { token }, transports: ['websocket', 'polling'], reconnection: true });
  return socket;
};

export const disconnectSocket = () => {
  socket?.disconnect();
  socket = null;
};

export const getSocket = () => socket;

export const waitForSocket = (timeoutMs = 8000) =>
  new Promise<Socket>((resolve, reject) => {
    if (socket?.connected) return resolve(socket);
    if (!socket) return reject(new Error('الاتصال اللحظي غير مفعّل'));
    const handle = () => { window.clearTimeout(timer); resolve(socket as Socket); };
    const timer = window.setTimeout(() => { socket?.off('connect', handle); reject(new Error('تعذر الاتصال بخدمة الرسائل')); }, timeoutMs);
    socket.once('connect', handle);
  });
