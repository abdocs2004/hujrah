import { lazy, Suspense } from 'react';
import { Route, Routes } from 'react-router-dom';
import { PublicLayout } from '../components/layout/PublicLayout';
import { PageLoader } from '../components/ui';
import { AdaptiveLayout, RedirectHome, RedirectTo, RequireAuth, RequireRole } from './guards';
import { AppShell } from '../components/layout/AppShell';

const page = <T extends { default: React.ComponentType }>(loader: () => Promise<T>) => lazy(loader);

const Landing = page(() => import('../pages/public/Landing'));
const About = page(() => import('../pages/public/About'));
const Terms = page(() => import('../pages/public/Terms'));
const Privacy = page(() => import('../pages/public/Privacy'));
const Security = page(() => import('../pages/public/Security'));
const Support = page(() => import('../pages/public/Support'));
const NotFound = page(() => import('../pages/public/NotFound'));

const Login = page(() => import('../pages/auth/Login'));
const Register = page(() => import('../pages/auth/Register'));
const VerifyEmail = page(() => import('../pages/auth/VerifyEmail'));
const ForgotPassword = page(() => import('../pages/auth/ForgotPassword'));
const ResetPassword = page(() => import('../pages/auth/ResetPassword'));

const Search = page(() => import('../pages/shared/Search'));
const PropertyDetails = page(() => import('../pages/shared/PropertyDetails'));
const Community = page(() => import('../pages/shared/Community'));
const PostDetails = page(() => import('../pages/shared/PostDetails'));
const Messages = page(() => import('../pages/shared/Messages'));
const Notifications = page(() => import('../pages/shared/Notifications'));
const Settings = page(() => import('../pages/shared/Settings'));
const Rentals = page(() => import('../pages/shared/Rentals'));
const RentalDetails = page(() => import('../pages/shared/RentalDetails'));
const PublicProfile = page(() => import('../pages/shared/PublicProfile'));

const StudentDashboard = page(() => import('../pages/student/Dashboard'));
const Favorites = page(() => import('../pages/student/Favorites'));
const StudentRequests = page(() => import('../pages/student/Requests'));

const OwnerDashboard = page(() => import('../pages/owner/Dashboard'));
const OwnerProperties = page(() => import('../pages/owner/Properties'));
const PropertyEditor = page(() => import('../pages/owner/PropertyEditor'));
const OwnerRequests = page(() => import('../pages/owner/Requests'));
const OwnerSaved = page(() => import('../pages/owner/Saved'));

const AdminOverview = page(() => import('../pages/admin/Overview'));
const AdminProperties = page(() => import('../pages/admin/Properties'));
const AdminUsers = page(() => import('../pages/admin/Users'));
const AdminVerification = page(() => import('../pages/admin/Verification'));
const AdminReports = page(() => import('../pages/admin/Reports'));
const AdminPosts = page(() => import('../pages/admin/Posts'));
const AdminReviews = page(() => import('../pages/admin/Reviews'));
const AdminRentals = page(() => import('../pages/admin/Rentals'));
const AdminConversations = page(() => import('../pages/admin/Conversations'));
const AdminUniversities = page(() => import('../pages/admin/Universities'));
const AdminAudit = page(() => import('../pages/admin/Audit'));
const AdminEmails = page(() => import('../pages/admin/Emails'));

export const AppRoutes = () => (
  <Suspense fallback={<div className="grid min-h-screen place-items-center"><PageLoader /></div>}>
    <Routes>
      {/* عام */}
      <Route element={<PublicLayout />}>
        <Route path="/" element={<Landing />} />
        <Route path="/about" element={<About />} />
        <Route path="/terms" element={<Terms />} />
        <Route path="/privacy" element={<Privacy />} />
        <Route path="/security" element={<Security />} />
        <Route path="/support" element={<Support />} />
      </Route>

      {/* مصادقة */}
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />
      <Route path="/forgot-password" element={<ForgotPassword />} />
      <Route path="/reset-password" element={<ResetPassword />} />
      <Route element={<RequireAuth />}><Route path="/verify-email" element={<VerifyEmail />} /></Route>

      {/* يتكيف مع الزائر والمسجَّل */}
      <Route element={<AdaptiveLayout />}>
        <Route path="/search" element={<Search />} />
        <Route path="/properties/:id" element={<PropertyDetails />} />
      </Route>

      {/* مسجَّلون: كل الأدوار */}
      <Route element={<RequireAuth />}>
        <Route element={<AppShell />}>
          <Route path="/community" element={<Community />} />
          <Route path="/community/:id" element={<PostDetails />} />
          <Route path="/messages" element={<Messages />} />
          <Route path="/messages/:id" element={<Messages />} />
          <Route path="/notifications" element={<Notifications />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="/users/:id" element={<PublicProfile />} />
          <Route element={<RequireRole roles={['student', 'owner']} />}>
            <Route path="/rentals" element={<Rentals />} />
            <Route path="/rentals/:id" element={<RentalDetails />} />
          </Route>

          <Route element={<RequireRole roles={['student']} />}>
            <Route path="/student" element={<StudentDashboard />} />
            <Route path="/student/favorites" element={<Favorites />} />
            <Route path="/student/requests" element={<StudentRequests />} />
          </Route>

          <Route element={<RequireRole roles={['owner']} />}>
            <Route path="/owner" element={<OwnerDashboard />} />
            <Route path="/owner/properties" element={<OwnerProperties />} />
            <Route path="/owner/properties/new" element={<PropertyEditor />} />
            <Route path="/owner/properties/:id/edit" element={<PropertyEditor />} />
            <Route path="/owner/requests" element={<OwnerRequests />} />
            <Route path="/owner/saved" element={<OwnerSaved />} />
          </Route>

          <Route element={<RequireRole roles={['admin']} />}>
            <Route path="/admin" element={<AdminOverview />} />
            <Route path="/admin/properties" element={<AdminProperties />} />
            <Route path="/admin/users" element={<AdminUsers />} />
            <Route path="/admin/verification" element={<AdminVerification />} />
            <Route path="/admin/reports" element={<AdminReports />} />
            <Route path="/admin/posts" element={<AdminPosts />} />
            <Route path="/admin/reviews" element={<AdminReviews />} />
            <Route path="/admin/rentals" element={<AdminRentals />} />
            <Route path="/admin/conversations" element={<AdminConversations />} />
            <Route path="/admin/universities" element={<AdminUniversities />} />
            <Route path="/admin/audit" element={<AdminAudit />} />
            <Route path="/admin/emails" element={<AdminEmails />} />
          </Route>
        </Route>
      </Route>

      {/* روابط قديمة */}
      <Route path="/home" element={<RedirectHome />} />
      <Route path="/dashboard" element={<RedirectHome />} />
      <Route path="/owner/home" element={<RedirectTo to="/owner" />} />
      <Route path="/owner/profile" element={<RedirectTo to="/owner/properties" />} />
      <Route path="/student/profile" element={<RedirectTo to="/settings" />} />
      <Route path="/favorites" element={<RedirectTo to="/student/favorites" />} />
      <Route path="/posts/:id" element={<RedirectTo to="/community/:id" />} />
      <Route path="/chat" element={<RedirectTo to="/messages" />} />
      <Route path="/chat/:id" element={<RedirectTo to="/messages/:id" />} />
      <Route path="/register/student" element={<RedirectTo to="/register" />} />
      <Route path="/register/owner" element={<RedirectTo to="/register?role=owner" />} />
      <Route path="/signup" element={<RedirectTo to="/register" />} />
      <Route path="/properties" element={<RedirectTo to="/search" />} />
      <Route path="*" element={<PublicLayout />}><Route path="*" element={<NotFound />} /></Route>
    </Routes>
  </Suspense>
);
