import { OAuth2Client } from 'google-auth-library';

const googleClient = new OAuth2Client();

export const verifyGoogleIdToken = async (idToken) => {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  if (!clientId) {
    throw new Error('GOOGLE_CLIENT_ID is missing from server environment configuration');
  }

  const ticket = await googleClient.verifyIdToken({
    idToken,
    audience: clientId,
  });
  return ticket.getPayload();
};
