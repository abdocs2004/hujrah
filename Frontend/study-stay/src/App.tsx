import { BrowserRouter } from 'react-router-dom';
import { GoogleOAuthProvider } from '@react-oauth/google';
import { AuthProvider } from './context/AuthContext';
import { ToastProvider } from './context/ToastContext';
import { UniversitiesProvider } from './context/UniversitiesContext';
import { AppRoutes } from './routes/AppRoutes';
import { ScrollToTop } from './components/common/ScrollToTop';

const googleClientId = import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined;

const Tree = () => (
  <BrowserRouter>
    <ScrollToTop />
    <ToastProvider>
      <AuthProvider>
        <UniversitiesProvider>
          <AppRoutes />
        </UniversitiesProvider>
      </AuthProvider>
    </ToastProvider>
  </BrowserRouter>
);

export default function App() {
  return googleClientId ? <GoogleOAuthProvider clientId={googleClientId}><Tree /></GoogleOAuthProvider> : <Tree />;
}
